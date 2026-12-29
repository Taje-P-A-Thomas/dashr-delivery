import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { call, demo, setup, signUp, skip, sql } from './harness.mjs';

describe('dispatcher view', { skip }, () => {
  let api;
  let db;
  let boss; // real dispatcher
  let sandbox; // demo dispatcher
  let ana; // real customer
  let demoCustomer;
  let cara; // real courier
  before(async () => {
    ({ api, db } = await setup('dispatch_test'));
    process.env.ADMIN_EMAILS = 'boss@example.com';
    boss = await signUp(api, { email: 'boss@example.com', name: 'Boss Hall' });
    delete process.env.ADMIN_EMAILS;
    sandbox = await demo(api, 'admin');
    ana = await signUp(api, { email: 'ana@example.com', name: 'Ana Brown' });
    demoCustomer = await demo(api, 'customer');
    cara = await signUp(api, { email: 'cara@example.com', name: 'Cara Lee', role: 'courier' });
  });
  after(async () => db?.closePool());

  const place = (who, serviceId) => call(api.orders, 'POST', { token: who.token, body: { serviceId } });
  const overview = (who) => call(api.dispatch, 'GET', { token: who.token });
  const act = (who, body) => call(api.dispatch, 'POST', { token: who.token, body });

  it('is only for dispatchers', async () => {
    assert.equal((await overview(ana)).status, 403);
    assert.equal((await overview(cara)).status, 403);
    assert.equal((await call(api.dispatch, 'GET')).status, 401);
  });

  it('shows every live job to a real dispatcher, and only demo jobs to the demo dispatcher', async () => {
    const real = (await place(ana, 'j-food')).body.order;
    const fake = (await place(demoCustomer, 'j-parcel')).body.order;
    const all = (await overview(boss)).body;
    assert.equal(all.sandboxed, false);
    assert.ok(all.jobs.some((j) => j.id === real.id) && all.jobs.some((j) => j.id === fake.id));
    assert.ok(all.couriers.some((c) => c.name === 'Cara Lee'));
    assert.ok(all.counts.open >= 2);
    const demoView = (await overview(sandbox)).body;
    assert.equal(demoView.sandboxed, true);
    assert.ok(demoView.jobs.every((j) => j.id !== real.id));
    assert.ok(demoView.jobs.some((j) => j.id === fake.id));
    assert.ok(demoView.couriers.every((c) => c.isDemo));
    // the demo dispatcher can't touch a real customer's order
    assert.equal((await act(sandbox, { id: real.id, action: 'cancel' })).status, 404);
    assert.equal((await act(sandbox, { id: fake.id, action: 'reassign', courierId: cara.user.id })).status, 404);
  });

  it('assigns a job to a courier, moves it between couriers and back to the board', async () => {
    const order = (await place(ana, 'j-grocery')).body.order;
    const live = await act(boss, { id: order.id, action: 'reassign', courierId: cara.user.id });
    assert.equal(live.status, 200);
    assert.equal(live.body.order.status, 'claimed');
    assert.equal(live.body.order.mode, 'live');
    assert.equal(live.body.order.courier.name, 'Cara Lee');
    // Cara now sees it as her active job
    const board = await call(api.jobs, 'GET', { token: cara.token });
    assert.equal(board.body.active.id, order.id);
    // a courier can't be given two live jobs
    const other = (await place(ana, 'j-food')).body.order;
    const twice = await act(boss, { id: other.id, action: 'reassign', courierId: cara.user.id });
    assert.equal(twice.status, 409);
    // hand it to a demo courier: it carries on from where it was
    const demoCourier = (await overview(boss)).body.couriers.find((c) => c.isDemo);
    const bot = await act(boss, { id: order.id, action: 'reassign', courierId: demoCourier.id });
    assert.equal(bot.body.order.mode, 'bot');
    assert.equal(bot.body.order.courier.id, demoCourier.id);
    // and back to the board
    const back = await act(boss, { id: order.id, action: 'reassign', courierId: null });
    assert.equal(back.body.order.status, 'placed');
    assert.equal(back.body.order.courier, null);
    assert.equal(back.body.order.autoAssignAt, null);
  });

  it("won't put a collected order back on the board, and cancels jobs", async () => {
    await sql(db, `update orders set status = 'cancelled', cancelled_at = now() where status = 'placed'`);
    const order = (await place(ana, 'j-parcel')).body.order;
    await act(boss, { id: order.id, action: 'reassign', courierId: cara.user.id });
    await call(api.jobs, 'POST', { token: cara.token, body: { id: order.id, action: 'status', status: 'picked_up' } });
    const back = await act(boss, { id: order.id, action: 'reassign', courierId: null });
    assert.equal(back.status, 409);
    const cancelled = await act(boss, { id: order.id, action: 'cancel' });
    assert.equal(cancelled.body.order.status, 'cancelled');
    assert.equal((await act(boss, { id: order.id, action: 'cancel' })).status, 409);
    // Cara is free again
    const board = await call(api.jobs, 'GET', { token: cara.token });
    assert.equal(board.body.active, null);
  });

  it('keeps the demo tidy: stale demo jobs finish and old demo history is trimmed', async () => {
    const { token, user } = await demo(api, 'courier');
    const order = (await place(demoCustomer, 'j-food')).body.order;
    await call(api.jobs, 'POST', { token, body: { id: order.id, action: 'claim' } });
    await sql(db, `update orders set updated_at = now() - interval '20 minutes' where id = $1`, [order.id]);
    for (let i = 0; i < 45; i++) {
      await sql(
        db,
        `insert into orders (customer_id, service_id, fee, tip, total, courier_payout, distance_m, status, cancelled_at)
         values ($1, 'j-food', 650, 0, 650, 520, 900, 'cancelled', now())`,
        [demoCustomer.user.id],
      );
    }
    await demo(api, 'customer'); // a demo sign-in tidies up
    const [row] = await sql(db, 'select mode, status from orders where id = $1', [order.id]);
    assert.equal(row.mode, 'bot');
    const view = await call(api.order, 'GET', { token: demoCustomer.token, query: `?id=${order.id}` });
    assert.equal(view.body.order.status, 'delivered');
    const [{ n }] = await sql(
      db,
      `select count(*)::int as n from orders where customer_id = $1 and status in ('delivered', 'cancelled')`,
      [demoCustomer.user.id],
    );
    assert.ok(n <= 41, `kept ${n}`);
    assert.ok(user.isDemo);
  });

  it('gives the shared demo customer room by closing its oldest live order', async () => {
    await sql(db, `update orders set status = 'cancelled', cancelled_at = now() where status = 'placed'`);
    const ids = [];
    for (let i = 0; i < 7; i++) ids.push((await place(demoCustomer, 'j-food')).body.order.id);
    const [first] = await sql(db, 'select status from orders where id = $1', [ids[0]]);
    assert.equal(first.status, 'cancelled');
  });
});
