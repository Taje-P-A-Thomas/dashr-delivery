/**
 * Accounts and sessions. Passwords are hashed with scrypt and a per-user salt and compared in constant time.
 * A session is a random 32-byte token the app keeps; the server stores only its SHA-256 hash.
 */
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from 'node:crypto';
import type { Role, UserView } from '../src/lib/apiTypes';
import { isUniqueViolation, one, rows, type Db } from './db';
import { badRequest, bearerToken, conflict, forbidden, HttpError, unauthorized } from './http';
import { DEMO_ADMIN_EMAIL, DEMO_CUSTOMER_EMAIL } from './schema';

const KEY_LENGTH = 64;
const SCRYPT: ScryptOptions = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const SESSION_DAYS = 30;
const DEMO_SESSION_DAYS = 1;

function scrypt(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scryptCb(password, salt, KEY_LENGTH, SCRYPT, (error, key) => (error ? reject(error) : resolve(key))),
  );
}

export async function hashPassword(password: string): Promise<{ hash: string; salt: string }> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt);
  return { hash: key.toString('hex'), salt: salt.toString('hex') };
}

export async function verifyPassword(password: string, salt: string, hash: string): Promise<boolean> {
  const expected = Buffer.from(hash, 'hex');
  const actual = await scrypt(password, Buffer.from(salt, 'hex'));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export type UserRow = {
  id: string;
  email: string;
  name: string;
  role: Role;
  is_demo: boolean;
  password_hash: string | null;
  password_salt: string | null;
};

export const toUserView = (u: UserRow): UserView => ({
  id: u.id,
  email: u.email,
  name: u.name,
  role: u.role,
  isDemo: u.is_demo,
});

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export type SignUpInput = { email: string; password: string; name: string; role: Role };

/** Checks a sign-up and returns clean values, or throws a 400 with a message per field. */
export function validateSignUp(body: Record<string, unknown>): SignUpInput {
  const fields: Record<string, string> = {};
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const name = typeof body.name === 'string' ? body.name.trim().replace(/\s+/g, ' ') : '';
  const role =
    body.role === 'courier' ? 'courier' : body.role === 'customer' || body.role === undefined ? 'customer' : null;
  if (!EMAIL.test(email) || email.length > 254) fields.email = 'Enter a valid email address.';
  else if (email.endsWith('@parcelwise.example')) fields.email = 'That address is kept for the demo accounts.';
  if (password.length < 8) fields.password = 'Use at least 8 characters.';
  else if (password.length > 200) fields.password = 'Use 200 characters or fewer.';
  if (name.length < 2 || name.length > 60) fields.name = 'Enter your name (2 to 60 characters).';
  if (!role) fields.role = 'Choose customer or courier.';
  if (Object.keys(fields).length) throw badRequest('Please check the highlighted fields.', fields);
  return { email, password, name, role: role as Role };
}

/** Emails listed in ADMIN_EMAILS (comma separated) become dispatchers when they sign up. */
const adminEmails = () =>
  new Set(
    (process.env.ADMIN_EMAILS ?? '')
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  );

export async function createSession(db: Db, userId: string, days = SESSION_DAYS): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await db.query(
    `insert into sessions (token_hash, user_id, expires_at) values ($1, $2, now() + make_interval(days => $3))`,
    [hashToken(token), userId, days],
  );
  // Expired sessions are cleared now and then, so the table stays small.
  if (Math.random() < 0.05) await db.query('delete from sessions where expires_at < now()');
  return token;
}

export async function signUp(db: Db, input: SignUpInput): Promise<{ token: string; user: UserView }> {
  const { hash, salt } = await hashPassword(input.password);
  const role: Role = adminEmails().has(input.email) ? 'admin' : input.role;
  try {
    const user = await one<UserRow>(
      db,
      `insert into users (email, name, role, password_hash, password_salt, vehicle, plate, avatar)
       values ($1, $2, $3, $4, $5, $6, $7, floor(random() * 6)::int)
       returning id, email, name, role, is_demo, password_hash, password_salt`,
      [
        input.email,
        input.name,
        role,
        hash,
        salt,
        role === 'courier' ? 'Scooter' : null,
        role === 'courier' ? 'New courier' : null,
      ],
    );
    if (!user) throw new Error('insert returned nothing');
    return { token: await createSession(db, user.id), user: toUserView(user) };
  } catch (error) {
    if (isUniqueViolation(error)) throw conflict('An account with that email already exists. Sign in instead.');
    throw error;
  }
}

export async function signIn(db: Db, emailRaw: unknown, password: unknown): Promise<{ token: string; user: UserView }> {
  const email = typeof emailRaw === 'string' ? emailRaw.trim().toLowerCase() : '';
  if (!email || typeof password !== 'string' || !password) throw badRequest('Enter your email and password.');
  const user = await one<UserRow>(
    db,
    'select id, email, name, role, is_demo, password_hash, password_salt from users where email = $1',
    [email],
  );
  // The same words whether the email or the password is wrong, so accounts can't be discovered.
  const wrong = new HttpError(401, 'wrong_password', "That email and password don't match.");
  if (!user || !user.password_hash || !user.password_salt) {
    await hashPassword(password); // spend the same time either way
    throw wrong;
  }
  if (!(await verifyPassword(password, user.password_salt, user.password_hash))) throw wrong;
  return { token: await createSession(db, user.id), user: toUserView(user) };
}

/** Signs into a shared demo account. A demo courier is one of the sample couriers that isn't on a live job. */
export async function demoSignIn(db: Db, role: unknown): Promise<{ token: string; user: UserView }> {
  if (role !== 'customer' && role !== 'courier' && role !== 'admin') throw badRequest('Choose a demo role.');
  const user =
    role === 'courier'
      ? await one<UserRow>(
          db,
          `select u.id, u.email, u.name, u.role, u.is_demo, u.password_hash, u.password_salt
             from users u
            where u.is_demo and u.role = 'courier'
            order by (select count(*) from orders o where o.courier_id = u.id and o.mode = 'live'
                        and o.status in ('claimed', 'picked_up', 'on_the_way')), random()
            limit 1`,
        )
      : await one<UserRow>(
          db,
          'select id, email, name, role, is_demo, password_hash, password_salt from users where email = $1',
          [role === 'customer' ? DEMO_CUSTOMER_EMAIL : DEMO_ADMIN_EMAIL],
        );
  if (!user) throw new Error('demo account missing');
  return { token: await createSession(db, user.id, DEMO_SESSION_DAYS), user: toUserView(user) };
}

/** The signed-in user for a request, or null. */
export async function currentUser(db: Db, request: Request): Promise<UserRow | null> {
  const token = bearerToken(request);
  if (!token) return null;
  return one<UserRow>(
    db,
    `select u.id, u.email, u.name, u.role, u.is_demo, u.password_hash, u.password_salt
       from sessions s join users u on u.id = s.user_id
      where s.token_hash = $1 and s.expires_at > now()`,
    [hashToken(token)],
  );
}

export async function requireUser(db: Db, request: Request, roles?: readonly Role[]): Promise<UserRow> {
  const user = await currentUser(db, request);
  if (!user) throw unauthorized();
  if (roles && !roles.includes(user.role)) throw forbidden();
  return user;
}

export async function signOut(db: Db, request: Request): Promise<void> {
  const token = bearerToken(request);
  if (token) await db.query('delete from sessions where token_hash = $1', [hashToken(token)]);
}

/** Sign-in attempts per network: 10 in any 10-minute window (demo sign-ins get their own, roomier, count). */
export const SIGN_IN_LIMIT = { seconds: 600, max: 10 };
export const DEMO_LIMIT = { seconds: 600, max: 40 };

/** Counts one attempt and throws a 429 once the network is over the limit. */
export async function checkRateLimit(
  db: Db,
  key: string,
  kind: 'signin' | 'demo' | 'signup',
  limit = kind === 'demo' ? DEMO_LIMIT : SIGN_IN_LIMIT,
  now = Date.now(),
): Promise<void> {
  const ms = limit.seconds * 1000;
  const slot = Math.floor(now / ms);
  const [row] = await rows<{ hits: number }>(
    db,
    `insert into auth_rate_hits (bucket, hits) values ($1, 1)
     on conflict (bucket) do update set hits = auth_rate_hits.hits + 1 returning hits`,
    [`${key}:${kind}:${slot}`],
  );
  if (Math.random() < 0.05) await db.query(`delete from auth_rate_hits where at < now() - interval '1 hour'`);
  if (row && row.hits > limit.max) {
    const retryAfter = Math.max(1, Math.ceil(((slot + 1) * ms - now) / 1000));
    const minutes = Math.ceil(retryAfter / 60);
    throw new HttpError(
      429,
      'rate_limited',
      `Too many tries from your network. Wait ${minutes} minute${minutes === 1 ? '' : 's'}, then try again.`,
      undefined,
      retryAfter,
    );
  }
}
