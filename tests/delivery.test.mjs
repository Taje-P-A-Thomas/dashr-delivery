import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { routeLength } from '../src/lib/geo.ts';
import { STATUS_LABEL, etaMinutes } from '../src/lib/orderUi.ts';
import { CITY_CENTER, couriers, itemCount, jobs } from '../src/lib/places.ts';
import { SPEED, fullRoute, jobById } from '../src/lib/store.tsx';

describe('demo delivery data', () => {
  it('has three jobs with routes that join at the pickup', () => {
    assert.equal(jobs.length, 3);
    for (const j of jobs) {
      assert.deepEqual(j.toPickup.at(-1), j.toDrop[0], `${j.id} pickup should join`);
      assert.ok(j.tip >= 0);
      for (const [lat, lng] of [...j.toPickup, ...j.toDrop]) {
        assert.ok(
          Math.abs(lat - CITY_CENTER[0]) < 0.1 && Math.abs(lng - CITY_CENTER[1]) < 0.1,
          `${j.id} stays in Kingston`,
        );
      }
    }
  });

  it('lists couriers with ratings out of 5', () => {
    for (const c of couriers) assert.ok(c.rating > 4 && c.rating <= 5);
  });

  it('counts "×N" items as N', () => {
    assert.equal(itemCount(['Bananas', 'Ackee (can) ×2', 'Coconut water ×6']), 9);
    assert.equal(itemCount([]), 0);
  });

  it('joins the two legs without repeating the pickup point', () => {
    const j = jobById('j-food');
    const route = fullRoute(j);
    assert.equal(route.length, j.toPickup.length + j.toDrop.length - 1);
    assert.ok(Math.abs(routeLength(route) - (routeLength(j.toPickup) + routeLength(j.toDrop))) < 1e-6);
  });
});

describe('order ETA', () => {
  const order = (status, metres) => ({
    id: 'o1',
    jobId: 'j-parcel',
    status,
    placedAt: 0,
    metres,
    dwell: 0,
    courier: 0,
  });
  const total = routeLength(fullRoute(jobById('j-parcel')));

  it('has a customer-facing label for every status', () => {
    assert.deepEqual(Object.keys(STATUS_LABEL), [
      'placed',
      'to_pickup',
      'at_pickup',
      'on_the_way',
      'arrived',
      'delivered',
      'cancelled',
    ]);
  });

  it('adds pickup time before collection and counts down after', () => {
    assert.equal(etaMinutes(order('placed', 0)), total / SPEED / 60 + 3);
    const half = etaMinutes(order('on_the_way', total / 2));
    assert.equal(half, total / 2 / SPEED / 60);
    assert.equal(etaMinutes(order('arrived', total)), 0);
  });
});
