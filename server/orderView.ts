/**
 * Reading orders: one SELECT with the customer, courier and latest location joined in, turned into the
 * OrderView the app reads. Demo-courier ("bot") positions are worked out from the time since they took the job.
 */
import type { OrderView } from '../src/lib/apiTypes';
import type { Job } from '../src/lib/places';
import { botState, legLengths, positionAt, type ServerStatus } from '../src/lib/progress';
import { one, rows, type Db } from './db';
import { notFound } from './http';
import type { UserRow } from './auth';
import { loadServices } from './services';

export type OrderRow = {
  id: string;
  customer_id: string;
  service_id: string;
  courier_id: string | null;
  status: ServerStatus;
  mode: 'live' | 'bot';
  fee: number;
  tip: number;
  total: number;
  courier_payout: number;
  distance_m: number;
  note: string | null;
  proof_note: string | null;
  rating: number | null;
  is_sample: boolean;
  auto_assign_at: Date | null;
  placed_at: Date;
  claimed_at: Date | null;
  picked_up_at: Date | null;
  delivered_at: Date | null;
  cancelled_at: Date | null;
  customer_name: string;
  customer_is_demo: boolean;
  courier_name: string | null;
  courier_vehicle: string | null;
  courier_plate: string | null;
  courier_avatar: number | null;
  courier_rating: string | null;
  ping_lat: number | null;
  ping_lng: number | null;
  ping_heading: number | null;
  ping_metres: number | null;
  ping_at: Date | null;
};

/** Every order read goes through this, so access rules and joins live in one place. */
export const ORDER_SELECT = `
  select o.*, c.name as customer_name, c.is_demo as customer_is_demo,
         k.name as courier_name, k.vehicle as courier_vehicle, k.plate as courier_plate, k.avatar as courier_avatar,
         coalesce((select round(avg(r.rating), 2) from orders r where r.courier_id = k.id and r.rating is not null),
                  k.seed_rating, 5)::text as courier_rating,
         p.lat as ping_lat, p.lng as ping_lng, p.heading as ping_heading, p.metres as ping_metres, p.at as ping_at
    from orders o
    join users c on c.id = o.customer_id
    left join users k on k.id = o.courier_id
    left join lateral (
      select lat, lng, heading, metres, at from courier_pings where order_id = o.id order by id desc limit 1
    ) p on true`;

const ms = (d: Date | null) => (d ? d.getTime() : null);

/** Where the courier is: the latest ping for a live job, the worked-out spot for a demo courier. */
function position(r: OrderRow, job: Job, now: number): OrderView['position'] {
  if (r.status === 'placed' || r.status === 'cancelled') return null;
  const { pickupAt, total } = legLengths(job);
  let metres: number;
  if (r.status === 'delivered') metres = total;
  else if (r.mode === 'bot' && r.claimed_at) metres = botState(job, (now - r.claimed_at.getTime()) / 1000).metres;
  else if (r.ping_metres !== null && r.ping_lat !== null && r.ping_lng !== null && r.ping_at) {
    return {
      metres: r.ping_metres,
      lat: r.ping_lat,
      lng: r.ping_lng,
      heading: r.ping_heading ?? 0,
      at: r.ping_at.getTime(),
    };
  } else metres = r.status === 'claimed' ? 0 : pickupAt;
  const p = positionAt(job, metres);
  return { metres, lat: p.pos[0], lng: p.pos[1], heading: p.heading, at: now };
}

const firstName = (name: string) => name.split(/\s+/)[0] ?? name;

/** Builds the API view. Couriers only see a customer's first name. */
export function toOrderView(r: OrderRow, job: Job, viewer: UserRow, now = Date.now()): OrderView {
  const fullNames = viewer.role === 'admin' || viewer.id === r.customer_id;
  return {
    id: r.id,
    serviceId: r.service_id,
    status: r.status,
    mode: r.mode,
    fee: r.fee,
    tip: r.tip,
    total: r.total,
    courierPayout: r.courier_payout,
    distanceM: r.distance_m,
    note: r.note,
    proofNote: r.proof_note,
    rating: r.rating,
    placedAt: r.placed_at.getTime(),
    claimedAt: ms(r.claimed_at),
    pickedUpAt: ms(r.picked_up_at),
    deliveredAt: ms(r.delivered_at),
    cancelledAt: ms(r.cancelled_at),
    autoAssignAt: ms(r.auto_assign_at),
    isSample: r.is_sample,
    customerName: fullNames ? r.customer_name : firstName(r.customer_name),
    courier:
      r.courier_id && r.courier_name
        ? {
            id: r.courier_id,
            name: r.courier_name,
            vehicle: r.courier_vehicle ?? 'Scooter',
            plate: r.courier_plate ?? '',
            rating: Number(r.courier_rating ?? 5),
            gradient: r.courier_avatar ?? 0,
          }
        : null,
    position: position(r, job, now),
  };
}

export async function toViews(db: Db, list: OrderRow[], viewer: UserRow): Promise<OrderView[]> {
  const services = await loadServices(db);
  const now = Date.now();
  return list.flatMap((r) => {
    const job = services.get(r.service_id);
    return job ? [toOrderView(r, job, viewer, now)] : [];
  });
}

/** Whether a user may see an order: its customer, its courier, any courier while it's open, or a dispatcher. */
export function canSee(r: OrderRow, user: UserRow): boolean {
  if (r.customer_id === user.id || r.courier_id === user.id) return true;
  if (user.role === 'courier') return r.status === 'placed';
  if (user.role === 'admin') return !user.is_demo || r.customer_is_demo;
  return false;
}

/** One order the user may see, or a 404 (the same answer for "missing" and "not yours"). */
export async function findOrder(db: Db, id: string, user: UserRow): Promise<OrderRow> {
  const row = await one<OrderRow>(db, `${ORDER_SELECT} where o.id = $1`, [id]);
  if (!row || !canSee(row, user)) throw notFound("We couldn't find that order.");
  return row;
}

export const selectOrders = (db: Db, where: string, values: unknown[]) =>
  rows<OrderRow>(db, `${ORDER_SELECT} ${where}`, values);
