// Runs the real api/ handlers against a local Postgres. Each test file gets its own schema, so files can
// run side by side. Without TEST_DATABASE_URL (as on GitHub CI) the server tests are skipped.
import pg from 'pg';

export const TEST_URL = process.env.TEST_DATABASE_URL ?? '';
export const skip = TEST_URL
  ? false
  : 'TEST_DATABASE_URL is not set (e.g. postgres://postgres:pg@localhost:5432/parcelwise_test)';

/** Points the server at a fresh, empty schema and returns the api modules. */
export async function setup(schema) {
  const admin = new pg.Client({ connectionString: TEST_URL });
  await admin.connect();
  await admin.query(`drop schema if exists ${schema} cascade`);
  await admin.query(`create schema ${schema}`);
  await admin.end();
  const url = new URL(TEST_URL);
  url.searchParams.set('options', `-c search_path=${schema}`);
  process.env.DATABASE_URL = url.toString();
  const [auth, orders, order, jobs, dispatch, catalogue, health, db] = await Promise.all([
    import('../../api/auth.ts'),
    import('../../api/orders.ts'),
    import('../../api/order.ts'),
    import('../../api/jobs.ts'),
    import('../../api/dispatch.ts'),
    import('../../api/catalogue.ts'),
    import('../../api/health.ts'),
    import('../../server/db.ts'),
  ]);
  return { api: { auth, orders, order, jobs, dispatch, catalogue, health }, db };
}

let ip = 1;
/** A fresh fake network address, so rate limits from one test don't spill into another. */
export const newIp = () => `10.0.${Math.floor(ip / 250)}.${ip++ % 250}`;

/** Calls a handler the way Vercel would and returns { status, body }. */
export async function call(handler, method, { body, token, query = '', address = '10.9.9.9' } = {}) {
  const headers = { 'content-type': 'application/json', 'x-forwarded-for': address };
  if (token) headers.authorization = `Bearer ${token}`;
  const request = new Request(`http://localhost/api/x${query}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const response = await handler[method](request);
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null, headers: response.headers };
}

export async function signUp(api, { email, role = 'customer', name = 'Test Person', password = 'correct horse 1' }) {
  const res = await call(api.auth, 'POST', {
    body: { action: 'signup', email, password, name, role },
    address: newIp(),
  });
  if (res.status !== 201) throw new Error(`sign-up failed: ${JSON.stringify(res.body)}`);
  return res.body;
}

export async function demo(api, role) {
  const res = await call(api.auth, 'POST', { body: { action: 'demo', role }, address: newIp() });
  if (res.status !== 200) throw new Error(`demo failed: ${JSON.stringify(res.body)}`);
  return res.body;
}

/** Runs SQL directly in the test schema (to move clocks forward and similar). */
export async function sql(db, text, values = []) {
  return (await db.getPool().query(text, values)).rows;
}
