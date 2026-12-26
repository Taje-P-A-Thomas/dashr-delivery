import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { bearing, distance, fmtDistance, fmtMinutes, pointAt, remaining, routeLength } from '../src/lib/geo.ts';

const close = (actual, expected, tolerance, msg) =>
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${msg ?? ''} expected ${expected} ± ${tolerance}, got ${actual}`,
  );

describe('geo helpers', () => {
  it('measures great-circle distance in metres', () => {
    assert.equal(distance([18, -76.8], [18, -76.8]), 0);
    // one degree of latitude is about 111.2 km
    close(distance([18, -76.8], [19, -76.8]), 111_195, 50);
    close(distance([18.0, -76.8], [18.0, -76.79]), 1_057, 5, 'east-west at Kingston');
  });

  it('gives compass bearings', () => {
    close(bearing([18, -76.8], [18.01, -76.8]), 0, 0.01, 'north');
    close(bearing([18, -76.8], [18, -76.79]), 90, 0.1, 'east');
    close(bearing([18, -76.8], [17.99, -76.8]), 180, 0.01, 'south');
    close(bearing([18, -76.8], [18, -76.81]), 270, 0.1, 'west');
  });

  const route = [
    [18.0, -76.8],
    [18.01, -76.8],
    [18.01, -76.79],
  ];

  it('adds up route lengths', () => {
    assert.equal(routeLength([[18, -76.8]]), 0);
    close(routeLength(route), distance(route[0], route[1]) + distance(route[1], route[2]), 1e-6);
  });

  it('finds the point and heading part-way along a route', () => {
    const first = distance(route[0], route[1]);
    const half = pointAt(route, first / 2);
    close(half.pos[0], 18.005, 1e-6);
    close(half.heading, 0, 0.01);
    assert.equal(half.index, 1);
    const onSecond = pointAt(route, first + 10);
    assert.equal(onSecond.index, 2);
    close(onSecond.heading, 90, 0.1);
    assert.deepEqual(pointAt(route, -50).pos, route[0]);
    assert.deepEqual(pointAt(route, 1e9).pos, route[2]);
  });

  it('returns what is left of the route ahead of a point', () => {
    const first = distance(route[0], route[1]);
    const rest = remaining(route, first / 2);
    assert.equal(rest.length, 3);
    assert.deepEqual(rest.slice(1), route.slice(1));
  });

  it('formats distances and minutes', () => {
    assert.equal(fmtDistance(347), '350 m');
    assert.equal(fmtDistance(1530), '1.5 km');
    assert.equal(fmtMinutes(0.4), '< 1 min');
    assert.equal(fmtMinutes(6.6), '7 min');
  });
});
