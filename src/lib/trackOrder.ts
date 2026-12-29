import type { CourierView, OrderView } from './apiTypes';
import { couriers, findJob, jobById } from './places';
import { quote } from './pricing';
import { botState, clientStatus, type ClientStatus } from './progress';
import type { Order } from './store';

/** One order as the customer screens show it, whether it lives on this phone or on the server. */
export type TrackOrder = {
  id: string;
  jobId: string;
  status: ClientStatus | 'cancelled';
  metres: number;
  placedAt: number;
  deliveredAt: number | null;
  rating: number | null;
  courier: CourierView | null;
  fee: number;
  tip: number;
  total: number;
  note: string | null;
  proofNote: string | null;
  /** When an unclaimed order goes to a demo courier (server orders only). */
  autoAssignAt: number | null;
  remote: boolean;
};

const localCourier = (index: number): CourierView => {
  const c = couriers[index % couriers.length];
  return {
    id: `local-${index}`,
    name: c.name,
    vehicle: c.vehicle,
    plate: c.plate,
    rating: c.rating,
    gradient: c.gradient,
  };
};

export function fromLocal(o: Order): TrackOrder {
  const q = quote(jobById(o.jobId));
  return {
    id: o.id,
    jobId: o.jobId,
    status: o.status,
    metres: o.metres,
    placedAt: o.placedAt,
    deliveredAt: o.deliveredAt ?? null,
    rating: o.rating ?? null,
    courier: o.status === 'placed' ? null : localCourier(o.courier),
    fee: q.fee,
    tip: q.tip,
    total: q.total,
    note: null,
    proofNote: o.status === 'delivered' ? 'Confirmed by you in the app' : null,
    autoAssignAt: null,
    remote: false,
  };
}

/**
 * A server order. `clockOffset` (server time minus phone time) lets a demo courier's position be worked
 * out on the phone between polls, so it glides instead of jumping every couple of seconds.
 */
export function fromServer(v: OrderView, now = Date.now(), clockOffset = 0): TrackOrder {
  const job = findJob(v.serviceId);
  let metres = v.position?.metres ?? 0;
  let status = v.status;
  if (
    job &&
    v.mode === 'bot' &&
    v.claimedAt &&
    (status === 'claimed' || status === 'picked_up' || status === 'on_the_way')
  ) {
    const state = botState(job, (now + clockOffset - v.claimedAt) / 1000);
    metres = state.metres;
    // never show it further along than "at the door" until the server says delivered
    status = state.status === 'delivered' ? 'on_the_way' : state.status;
  }
  return {
    id: v.id,
    jobId: v.serviceId,
    status: job ? clientStatus(status, metres, job) : 'placed',
    metres,
    placedAt: v.placedAt,
    deliveredAt: v.deliveredAt,
    rating: v.rating,
    courier: v.courier,
    fee: v.fee,
    tip: v.tip,
    total: v.total,
    note: v.note,
    proofNote: v.proofNote,
    autoAssignAt: v.autoAssignAt,
    remote: true,
  };
}

export const isFinished = (o: Pick<TrackOrder, 'status'>) => o.status === 'delivered' || o.status === 'cancelled';
