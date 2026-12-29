import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { routeLength } from '../src/lib/geo.ts';
import { fullRoute, jobById, jobs } from '../src/lib/places.ts';
import { COURIER_SHARE, TIP_CHOICES, isTipChoice, money, quote } from '../src/lib/pricing.ts';
import { botSecondsAt, botState, clientStatus, legLengths } from '../src/lib/progress.ts';
import { DEMO_FACTOR, DOOR_WAIT, DWELL, SPEED } from '../src/lib/sim.ts';

describe('delivery pricing', () => {
  it('prices the sample jobs from their routes (the same fees the app always showed)', () => {
    assert.deepEqual(
      jobs.map((j) => quote(j).fee),
      [650, 500, 800],
    );
  });

  it('adds the tip to the total and gives the courier their share plus the whole tip', () => {
    const q = quote(jobById('j-grocery'), 200);
    assert.equal(q.total, q.fee + 200);
    assert.equal(q.courierPayout, Math.round((q.fee * COURIER_SHARE) / 10) * 10 + 200);
    assert.ok(q.fee % 10 === 0);
  });

  it('only accepts the offered tips, falling back to none', () => {
    for (const t of TIP_CHOICES) assert.ok(isTipChoice(t));
    assert.equal(isTipChoice(150), false);
    assert.equal(isTipChoice('100'), false);
    assert.equal(quote(jobById('j-food'), 123).tip, 0);
    assert.ok(
      jobs.every((j) => isTipChoice(j.tip)),
      'every suggested tip is one of the choices',
    );
  });

  it('measures distance and time from the route', () => {
    const j = jobById('j-parcel');
    const q = quote(j);
    assert.equal(q.distanceM, Math.round(routeLength(j.toDrop)));
    assert.ok(Math.abs(q.minutes - (routeLength(fullRoute(j)) / SPEED / 60 + 3)) < 1e-9);
    assert.equal(money(1500), `J$${(1500).toLocaleString()}`);
  });
});

describe('demo courier progress', () => {
  const job = jobById('j-food');
  const v = SPEED * DEMO_FACTOR;
  const { pickupAt, total } = legLengths(job);

  it('rides to the store, waits, rides to the door, waits, then delivers', () => {
    assert.deepEqual(botState(job, 0), { status: 'claimed', metres: 0 });
    assert.equal(botState(job, pickupAt / v + 1).status, 'picked_up');
    const onWay = botState(job, pickupAt / v + DWELL + 1);
    assert.equal(onWay.status, 'on_the_way');
    assert.ok(Math.abs(onWay.metres - (pickupAt + v)) < 1e-6);
    const atDoor = botState(job, (total - pickupAt) / v + pickupAt / v + DWELL + 1);
    assert.deepEqual(atDoor, { status: 'on_the_way', metres: total });
    assert.equal(botState(job, total / v + DWELL + DOOR_WAIT + 1).status, 'delivered');
  });

  it('can carry on from any point along the route', () => {
    for (const m of [0, pickupAt / 2, pickupAt + 50, total]) {
      assert.ok(Math.abs(botState(job, botSecondsAt(job, m)).metres - m) < 1e-6);
    }
  });

  it('shows the customer the finer state from the position', () => {
    assert.equal(clientStatus('claimed', 10, job), 'to_pickup');
    assert.equal(clientStatus('claimed', pickupAt, job), 'at_pickup');
    assert.equal(clientStatus('picked_up', pickupAt, job), 'at_pickup');
    assert.equal(clientStatus('on_the_way', pickupAt + 50, job), 'on_the_way');
    assert.equal(clientStatus('on_the_way', total, job), 'arrived');
    assert.equal(clientStatus('cancelled', 0, job), 'cancelled');
  });
});
