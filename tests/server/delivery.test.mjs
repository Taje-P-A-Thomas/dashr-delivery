import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { quote } from '../../src/lib/pricing.ts';
import { legLengths } from '../../src/lib/progress.ts';
import { jobById } from '../../src/lib/places.ts';
import { call, demo, setup, signUp, skip, sql } from './harness.mjs';

describe('orders, the job board and tracking', { skip }, () => {
  let api;
  let db;
  let ana; // customer
  let ben; // customer
  let cara; // courier
  let dev; // courier
  before(async () => {
    ({ api, db } = await setup('delivery_test'));
    ana = await signUp(api, { email: 'ana@example.com', name: 'Ana Brown' });
    ben = await signUp(api, { email: 'ben@example.com', name: 'Ben Grey' });
    cara = await signUp(api, { email: 'cara@example.com', name: 'Cara Lee', role: 'courier' });
    dev = await signUp(api, { email: 'dev@example.com', name: 'Dev Ray', role: 'courier' });
  });
  after(async () => db?.closePool());

  const place = (who, body) => call(api.orders, 'POST', { token: who.token, body });
  const jobs = (who, body) => call(api.jobs, body ? 'POST' : 'GET', { token: who.token, body });

  it('lists the catalogue with server prices', async () => {
    const res = await call(api.catalogue, 'GET');
    assert.equal(res.status, 200);
    assert.equal(res.body.services.length, 3);
    for (const s of res.body.services) assert.equal(s.fee, quote(jobById(s.id)).fee);
  });

  it('prices an order on the server and ignores a price sent by the app', async () => {
    const res = await place(ana, { serviceId: 'j-food', tip: 200, fee: 1, total: 1 });
    assert.equal(res.status, 201);
    const q = quote(jobById('j-food'), 200);
    assert.equal(res.body.order.fee, q.fee);
    assert.equal(res.body.order.total, q.fee + 200);
    assert.equal(res.body.order.courierPayout, q.courierPayout);
    assert.equal(res.body.order.status, 'placed');
    assert.ok(res.body.order.autoAssignAt > Date.now());
  });

  it('validates the service, tip and note, and only customers can order', async () => {
    assert.equal((await place(ana, { serviceId: 'j-nope' })).status, 404);
    assert.equal((await place(ana, { serviceId: 'j-food', tip: 123 })).status, 400);
    assert.equal((await place(ana, { serviceId: 'j-food', note: 'x'.repeat(141) })).status, 400);
    assert.equal((await place(cara, { serviceId: 'j-food' })).status, 403);
    assert.equal((await call(api.orders, 'POST', { body: { serviceId: 'j-food' } })).status, 401);
  });

  it("keeps each customer's orders private", async () => {
    const mine = await place(ben, { serviceId: 'j-parcel', note: 'Gate code is on the sign' });
    const id = mine.body.order.id;
    assert.equal((await call(api.order, 'GET', { token: ben.token, query: `?id=${id}` })).status, 200);
    assert.equal((await call(api.order, 'GET', { token: ana.token, query: `?id=${id}` })).status, 404);
    assert.equal((await call(api.order, 'POST', { token: ana.token, body: { id, action: 'cancel' } })).status, 404);
    const list = await call(api.orders, 'GET', { token: ana.token });
    assert.ok(list.body.orders.every((o) => o.id !== id));
    assert.equal((await call(api.order, 'GET', { token: ana.token, query: '?id=not-a-uuid' })).status, 404);
  });

  it('lets exactly one courier claim a job when two try at once', async () => {
    const { order } = (await place(ana, { serviceId: 'j-grocery' })).body;
    const [a, b] = await Promise.all([
      jobs(cara, { id: order.id, action: 'claim' }),
      jobs(dev, { id: order.id, action: 'claim' }),
    ]);
    assert.deepEqual([a.status, b.status].sort(), [200, 409]);
    const loser = a.status === 409 ? a : b;
    assert.match(loser.body.message, /Another courier/);
    const [row] = await sql(db, 'select courier_id, status, mode from orders where id = $1', [order.id]);
    assert.equal(row.status, 'claimed');
    assert.equal(row.mode, 'live');
    // the winner now holds one live job and can't claim another
    const winner = a.status === 200 ? cara : dev;
    const other = (await place(ben, { serviceId: 'j-food' })).body.order;
    const second = await jobs(winner, { id: other.id, action: 'claim' });
    assert.equal(second.status, 409);
    assert.match(second.body.message, /Finish your current delivery/);
    // hand both back for the next test
    assert.equal((await jobs(winner, { id: order.id, action: 'release' })).status, 200);
    await sql(db, `update orders set status = 'cancelled', cancelled_at = now() where status = 'placed'`);
  });

  it('runs a live delivery: claim, pings, picked up, on the way, delivered with proof, rating', async () => {
    const { order } = (await place(ana, { serviceId: 'j-parcel', tip: 0 })).body;
    const board = await jobs(cara);
    assert.ok(board.body.open.some((o) => o.id === order.id));
    assert.equal(board.body.open.find((o) => o.id === order.id).customerName, 'Ana');
    assert.equal((await jobs(cara, { id: order.id, action: 'claim' })).status, 200);
    const { pickupAt, total } = legLengths(jobById('j-parcel'));

    // only the assigned courier may share a location
    const intruder = await jobs(dev, { id: order.id, action: 'ping', lat: 18, lng: -76.8, heading: 0, metres: 10 });
    assert.equal(intruder.status, 404);
    const bad = await jobs(cara, { id: order.id, action: 'ping', lat: 200, lng: -76.8, heading: 0, metres: 10 });
    assert.equal(bad.status, 400);

    await sql(db, `update courier_pings set at = now() - interval '5 seconds'`);
    const ping = await jobs(cara, { id: order.id, action: 'ping', lat: 18.02, lng: -76.77, heading: 90, metres: 400 });
    assert.equal(ping.status, 200);
    assert.equal(ping.body.stored, true);
    const tracked = await call(api.order, 'GET', { token: ana.token, query: `?id=${order.id}` });
    assert.equal(tracked.body.order.position.metres, 400);
    assert.equal(tracked.body.order.courier.name, 'Cara Lee');

    // skipping a step is refused
    const early = await jobs(cara, { id: order.id, action: 'status', status: 'on_the_way' });
    assert.equal(early.status, 409);
    assert.equal((await jobs(cara, { id: order.id, action: 'status', status: 'picked_up' })).status, 200);
    // can't hand back a collected order
    assert.equal((await jobs(cara, { id: order.id, action: 'release' })).status, 409);
    // leaving the store moves it on the way
    await sql(db, `update courier_pings set at = now() - interval '5 seconds'`);
    const moving = await jobs(cara, {
      id: order.id,
      action: 'ping',
      lat: 18.02,
      lng: -76.76,
      heading: 90,
      metres: pickupAt + 100,
    });
    assert.equal(moving.body.status, 'on_the_way');

    const noProof = await jobs(cara, { id: order.id, action: 'status', status: 'delivered', proofNote: ' ' });
    assert.equal(noProof.status, 400);
    assert.ok(noProof.body.fields.proofNote);
    const done = await jobs(cara, {
      id: order.id,
      action: 'status',
      status: 'delivered',
      proofNote: 'Left with the guard',
    });
    assert.equal(done.status, 200);
    assert.equal(done.body.order.status, 'delivered');
    assert.equal(done.body.order.proofNote, 'Left with the guard');
    assert.equal(done.body.order.position.metres, total);

    // pings stop once delivered
    await sql(db, `update courier_pings set at = now() - interval '5 seconds'`);
    const late = await jobs(cara, { id: order.id, action: 'ping', lat: 18, lng: -76.8, heading: 0, metres: 1 });
    assert.equal(late.status, 409);

    // earnings and history
    const after = await jobs(cara);
    assert.equal(after.body.active, null);
    assert.equal(after.body.earnings.trips, 1);
    assert.equal(after.body.earnings.today, quote(jobById('j-parcel'), 0).courierPayout);
    const history = await call(api.orders, 'GET', { token: cara.token });
    assert.equal(history.body.orders[0].id, order.id);

    // rating: only the customer, 1 to 5, once delivered
    assert.equal(
      (await call(api.order, 'POST', { token: ana.token, body: { id: order.id, action: 'rate', rating: 9 } })).status,
      400,
    );
    const rated = await call(api.order, 'POST', {
      token: ana.token,
      body: { id: order.id, action: 'rate', rating: 4 },
    });
    assert.equal(rated.body.order.rating, 4);
    assert.equal(rated.body.order.courier.rating, 4);
  });

  it('caps live orders per customer and lets them cancel until a courier claims', async () => {
    await sql(db, `update orders set status = 'cancelled', cancelled_at = now() where status = 'placed'`);
    const ids = [];
    for (let i = 0; i < 3; i++) ids.push((await place(ben, { serviceId: 'j-food' })).body.order.id);
    const fourth = await place(ben, { serviceId: 'j-food' });
    assert.equal(fourth.status, 409);
    const cancelled = await call(api.order, 'POST', { token: ben.token, body: { id: ids[0], action: 'cancel' } });
    assert.equal(cancelled.body.order.status, 'cancelled');
    assert.equal((await jobs(dev, { id: ids[1], action: 'claim' })).status, 200);
    const tooLate = await call(api.order, 'POST', { token: ben.token, body: { id: ids[1], action: 'cancel' } });
    assert.equal(tooLate.status, 409);
    const claimCancelled = await jobs(cara, { id: ids[0], action: 'claim' });
    assert.match(claimCancelled.body.message, /cancelled/);
  });

  it('pages through order history', async () => {
    await sql(
      db,
      `update orders set status = 'delivered', proof_note = 'x', courier_id = $1 where customer_id = (select id from users where email = 'ben@example.com')`,
      [dev.user.id],
    );
    for (let i = 0; i < 22; i++) {
      await sql(
        db,
        `insert into orders (customer_id, service_id, fee, tip, total, courier_payout, distance_m, status, courier_id, proof_note, placed_at)
         values ($1, 'j-food', 650, 0, 650, 520, 900, 'delivered', $2, 'ok', now() - make_interval(mins => $3))`,
        [ben.user.id, dev.user.id, i + 10],
      );
    }
    const first = await call(api.orders, 'GET', { token: ben.token });
    assert.equal(first.body.orders.length, 20);
    assert.ok(first.body.nextBefore);
    const second = await call(api.orders, 'GET', { token: ben.token, query: `?before=${first.body.nextBefore}` });
    assert.ok(second.body.orders.length > 0);
    const ids = new Set(first.body.orders.map((o) => o.id));
    assert.ok(second.body.orders.every((o) => !ids.has(o.id)));
    assert.equal(second.body.nextBefore, null);
  });

  it('hands an unclaimed order to a demo courier, which delivers it on demo time', async () => {
    const { order } = (await place(ana, { serviceId: 'j-food' })).body;
    await sql(db, `update orders set auto_assign_at = now() - interval '1 second' where id = $1`, [order.id]);
    let view = (await call(api.order, 'GET', { token: ana.token, query: `?id=${order.id}` })).body.order;
    assert.equal(view.status, 'claimed');
    assert.equal(view.mode, 'bot');
    assert.ok(view.courier);
    await sql(db, `update orders set claimed_at = now() - interval '10 minutes' where id = $1`, [order.id]);
    view = (await call(api.order, 'GET', { token: ana.token, query: `?id=${order.id}` })).body.order;
    assert.equal(view.status, 'delivered');
    assert.ok(view.proofNote);
  });

  it('gives a courier with an empty board a sample job to try', async () => {
    await sql(db, `update orders set status = 'cancelled', cancelled_at = now() where status = 'placed'`);
    const { token } = await demo(api, 'courier');
    const board = await call(api.jobs, 'GET', { token });
    assert.equal(board.status, 200);
    assert.equal(board.body.open.length, 1);
    assert.equal(board.body.open[0].isSample, true);
    assert.equal(board.body.open[0].autoAssignAt, null);
  });
});
