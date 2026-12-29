import { pointAt, routeLength, type LatLng } from './geo';
import { fullRoute, type Job } from './places';
import { DEMO_FACTOR, DOOR_WAIT, DWELL, SPEED } from './sim';

/** Order states as the server stores them. */
export const SERVER_STATUSES = ['placed', 'claimed', 'picked_up', 'on_the_way', 'delivered', 'cancelled'] as const;
export type ServerStatus = (typeof SERVER_STATUSES)[number];
export const ACTIVE_STATUSES: readonly ServerStatus[] = ['claimed', 'picked_up', 'on_the_way'];

/** The finer states the app shows a customer (the on-device simulation uses the same ones). */
export type ClientStatus = 'placed' | 'to_pickup' | 'at_pickup' | 'on_the_way' | 'arrived' | 'delivered';

/** Within this many metres of the drop-off, the courier counts as at the door. */
export const AT_DOOR_M = 15;
/** A courier more than this far past the pickup is on the way, so the server moves the order on. */
export const LEFT_PICKUP_M = 25;

export const legLengths = (job: Job) => ({ pickupAt: routeLength(job.toPickup), total: routeLength(fullRoute(job)) });

/** What a customer sees for a server order, given where the courier is along the route. */
export function clientStatus(status: ServerStatus, metres: number, job: Job): ClientStatus | 'cancelled' {
  const { pickupAt, total } = legLengths(job);
  switch (status) {
    case 'placed':
      return 'placed';
    case 'claimed':
      return metres >= pickupAt - AT_DOOR_M ? 'at_pickup' : 'to_pickup';
    case 'picked_up':
      return 'at_pickup';
    case 'on_the_way':
      return metres >= total - AT_DOOR_M ? 'arrived' : 'on_the_way';
    case 'delivered':
      return 'delivered';
    default:
      return 'cancelled';
  }
}

/**
 * Where a demo courier is, worked out from the seconds since it took the job (demo speed).
 * It rides to the store, waits there, rides to the customer, waits at the door, then delivers.
 */
export function botState(job: Job, seconds: number): { status: ServerStatus; metres: number } {
  const v = SPEED * DEMO_FACTOR;
  const { pickupAt, total } = legLengths(job);
  const toStore = pickupAt / v;
  const toDoor = (total - pickupAt) / v;
  const t = Math.max(0, seconds);
  if (t < toStore) return { status: 'claimed', metres: t * v };
  if (t < toStore + DWELL) return { status: 'picked_up', metres: pickupAt };
  if (t < toStore + DWELL + toDoor) return { status: 'on_the_way', metres: pickupAt + (t - toStore - DWELL) * v };
  if (t < toStore + DWELL + toDoor + DOOR_WAIT) return { status: 'on_the_way', metres: total };
  return { status: 'delivered', metres: total };
}

/** The inverse of botState for a point along the route, so a job handed to a demo courier carries on from there. */
export function botSecondsAt(job: Job, metres: number): number {
  const v = SPEED * DEMO_FACTOR;
  const { pickupAt, total } = legLengths(job);
  const m = Math.min(Math.max(0, metres), total);
  return m <= pickupAt ? m / v : pickupAt / v + DWELL + (m - pickupAt) / v;
}

/** Position, heading and the matching metres for a point along a job's whole route. */
export function positionAt(job: Job, metres: number): { pos: LatLng; heading: number } {
  const p = pointAt(fullRoute(job), metres);
  return { pos: p.pos, heading: p.heading };
}
