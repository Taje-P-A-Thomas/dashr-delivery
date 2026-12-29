import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { call, demo, newIp, setup, signUp, skip, sql } from './harness.mjs';

describe('accounts and sessions', { skip }, () => {
  let api;
  let db;
  before(async () => {
    ({ api, db } = await setup('auth_test'));
  });
  after(async () => db?.closePool());

  it('answers the health check once the schema exists', async () => {
    const res = await call(api.health, 'GET');
    assert.equal(res.status, 200);
    assert.equal(res.body.ok, true);
  });

  it('signs up, stores only a salted scrypt hash and a hashed session token', async () => {
    const { token, user } = await signUp(api, { email: 'Ana@Example.com', name: '  Ana   Brown ' });
    assert.equal(user.email, 'ana@example.com');
    assert.equal(user.name, 'Ana Brown');
    assert.equal(user.role, 'customer');
    assert.match(token, /^[A-Za-z0-9_-]{43}$/);
    const [row] = await sql(db, 'select password_hash, password_salt from users where email = $1', ['ana@example.com']);
    assert.equal(row.password_hash.length, 128);
    assert.equal(row.password_salt.length, 32);
    assert.ok(!row.password_hash.includes('correct'));
    const sessions = await sql(db, 'select token_hash, expires_at from sessions');
    assert.ok(sessions.every((s) => s.token_hash !== token && s.token_hash.length === 64));
    const days = (sessions.at(-1).expires_at - Date.now()) / 86_400_000;
    assert.ok(days > 29.9 && days <= 30);
  });

  it('gives clear messages for each bad field', async () => {
    const res = await call(api.auth, 'POST', {
      body: { action: 'signup', email: 'nope', password: 'short', name: 'A', role: 'pilot' },
      address: newIp(),
    });
    assert.equal(res.status, 400);
    assert.deepEqual(Object.keys(res.body.fields).sort(), ['email', 'name', 'password', 'role']);
  });

  it('refuses a second account with the same email', async () => {
    await signUp(api, { email: 'dup@example.com' });
    const res = await call(api.auth, 'POST', {
      body: { action: 'signup', email: 'DUP@example.com', password: 'another pass', name: 'Dup' },
      address: newIp(),
    });
    assert.equal(res.status, 409);
  });

  it('signs in with the right password only, with the same words for any mistake', async () => {
    await signUp(api, { email: 'sam@example.com', password: 'sam password 9' });
    const address = newIp();
    const good = await call(api.auth, 'POST', {
      body: { action: 'signin', email: 'sam@example.com', password: 'sam password 9' },
      address,
    });
    assert.equal(good.status, 200);
    const me = await call(api.auth, 'GET', { token: good.body.token });
    assert.equal(me.body.user.email, 'sam@example.com');
    const wrong = await call(api.auth, 'POST', {
      body: { action: 'signin', email: 'sam@example.com', password: 'nope nope' },
      address,
    });
    const missing = await call(api.auth, 'POST', {
      body: { action: 'signin', email: 'nobody@example.com', password: 'nope nope' },
      address,
    });
    assert.equal(wrong.status, 401);
    assert.equal(missing.status, 401);
    assert.equal(wrong.body.message, missing.body.message);
  });

  it('limits sign-in attempts to 10 per network per 10 minutes', async () => {
    const address = newIp();
    const attempt = () =>
      call(api.auth, 'POST', { body: { action: 'signin', email: 'x@example.com', password: 'bad bad bad' }, address });
    for (let i = 0; i < 10; i++) assert.equal((await attempt()).status, 401);
    const blocked = await attempt();
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get('retry-after')) > 0);
    assert.match(blocked.body.message, /Too many tries/);
    // another network is unaffected
    const other = await call(api.auth, 'POST', {
      body: { action: 'signin', email: 'x@example.com', password: 'bad bad bad' },
      address: newIp(),
    });
    assert.equal(other.status, 401);
  });

  it('rejects expired, unknown and malformed tokens', async () => {
    const { token } = await signUp(api, { email: 'old@example.com' });
    await sql(db, `update sessions set expires_at = now() - interval '1 minute'`);
    assert.equal((await call(api.auth, 'GET', { token })).status, 401);
    assert.equal((await call(api.auth, 'GET', { token: 'A'.repeat(43) })).status, 401);
    assert.equal((await call(api.auth, 'GET', { token: 'bad token' })).status, 401);
    assert.equal((await call(api.auth, 'GET')).status, 401);
  });

  it('signs out by deleting the session', async () => {
    const { token } = await signUp(api, { email: 'bye@example.com' });
    assert.equal((await call(api.auth, 'POST', { body: { action: 'signout' }, token })).status, 200);
    assert.equal((await call(api.auth, 'GET', { token })).status, 401);
  });

  it('has one-tap demo accounts for each role, with no password', async () => {
    for (const role of ['customer', 'courier', 'admin']) {
      const { user, token } = await demo(api, role);
      assert.equal(user.role, role);
      assert.equal(user.isDemo, true);
      assert.ok(token);
    }
    const res = await call(api.auth, 'POST', {
      body: { action: 'signin', email: 'demo-customer@parcelwise.example', password: 'anything at all' },
      address: newIp(),
    });
    assert.equal(res.status, 401);
    const taken = await call(api.auth, 'POST', {
      body: { action: 'signup', email: 'demo-x@parcelwise.example', password: 'whatever 123', name: 'Faker' },
      address: newIp(),
    });
    assert.equal(taken.status, 400);
  });

  it('makes ADMIN_EMAILS addresses dispatchers', async () => {
    process.env.ADMIN_EMAILS = 'boss@example.com';
    const { user } = await signUp(api, { email: 'boss@example.com' });
    assert.equal(user.role, 'admin');
    delete process.env.ADMIN_EMAILS;
  });

  it('refuses unknown actions, bad JSON and huge bodies', async () => {
    assert.equal((await call(api.auth, 'POST', { body: { action: 'hack' } })).status, 400);
    const big = await call(api.auth, 'POST', { body: { action: 'signin', email: 'x'.repeat(20_000) } });
    assert.equal(big.status, 400);
    const res = await api.auth.POST(new Request('http://localhost/api/auth', { method: 'POST', body: '{nope' }));
    assert.equal(res.status, 400);
  });
});
