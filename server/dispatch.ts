/**
 * Dispatcher (admin) view: every live job, the couriers and their load, reassigning a job, putting it back
 * on the board, or cancelling it. The demo dispatcher is sandboxed to orders from demo customers.
 */
import type { DispatchCourier, DispatchResponse, OrderView } from '../src/lib/apiTypes';
import { botSecondsAt, legLengths } from '../src/lib/progress';
import { isUniqueViolation, one, rows, type Db } from './db';
import { conflict, notFound } from './http';
import type { UserRow } from './auth';
import { tick } from './demoCouriers';
import { tidyDemo } from './demoTidy';
import { findOrder, selectOrders, toOrderView, toViews } from './orderView';
import { serviceById } from './services';

const scope = (admin: UserRow) => (admin.is_demo ? 'and c.is_demo' : '');

export async function overview(db: Db, admin: UserRow): Promise<DispatchResponse> {
  if (admin.is_demo && Math.random() < 0.2) await tidyDemo(db);
  await tick(db);
  const jobs = await selectOrders(
    db,
    `where o.status in ('placed', 'claimed', 'picked_up', 'on_the_way') ${scope(admin)}
      order by o.placed_at limit 100`,
    [],
  );
  const couriers = await rows<{
    id: string;
    name: string;
    vehicle: string | null;
    plate: string | null;
    avatar: number;
    is_demo: boolean;
    rating: string;
    active_jobs: string;
  }>(
    db,
    `select u.id, u.name, u.vehicle, u.plate, u.avatar, u.is_demo,
            coalesce((select round(avg(r.rating), 2) from orders r where r.courier_id = u.id and r.rating is not null),
                     u.seed_rating, 5)::text as rating,
            (select count(*) from orders o where o.courier_id = u.id
               and o.status in ('claimed', 'picked_up', 'on_the_way'))::text as active_jobs
       from users u where u.role = 'courier' ${admin.is_demo ? 'and u.is_demo' : ''}
      order by u.is_demo, u.name limit 100`,
  );
  const counts = await one<{ open: string; moving: string; delivered: string }>(
    db,
    `select count(*) filter (where o.status = 'placed')::text as open,
            count(*) filter (where o.status in ('claimed', 'picked_up', 'on_the_way'))::text as moving,
            count(*) filter (where o.status = 'delivered'
              and o.delivered_at >= date_trunc('day', now() at time zone 'America/Jamaica') at time zone 'America/Jamaica')::text
              as delivered
       from orders o join users c on c.id = o.customer_id where true ${scope(admin)}`,
  );
  const list: DispatchCourier[] = couriers.map((c) => ({
    id: c.id,
    name: c.name,
    vehicle: c.vehicle ?? 'Scooter',
    plate: c.plate ?? '',
    rating: Number(c.rating),
    gradient: c.avatar,
    isDemo: c.is_demo,
    activeJobs: Number(c.active_jobs),
  }));
  return {
    jobs: await toViews(db, jobs, admin),
    couriers: list,
    counts: {
      open: Number(counts?.open ?? 0),
      moving: Number(counts?.moving ?? 0),
      deliveredToday: Number(counts?.delivered ?? 0),
    },
    sandboxed: admin.is_demo,
  };
}

async function viewFor(db: Db, admin: UserRow, id: string): Promise<OrderView> {
  const row = await findOrder(db, id, admin);
  return toOrderView(row, await serviceById(db, row.service_id), admin);
}

/**
 * Gives a job to another courier, or back to the board when courierId is null. A demo courier carries on
 * from where the job is on the route; a signed-in courier picks it up live (one live job each).
 */
export async function reassign(db: Db, admin: UserRow, id: string, courierId: string | null): Promise<OrderView> {
  const order = await findOrder(db, id, admin);
  if (order.status === 'delivered' || order.status === 'cancelled') {
    throw conflict(`This order is already ${order.status}.`);
  }
  if (courierId === null) {
    if (order.status !== 'placed' && order.status !== 'claimed') {
      throw conflict('The order has been collected, so give it to another courier instead.');
    }
    await db.query(
      `update orders set status = 'placed', courier_id = null, mode = 'live', claimed_at = null, auto_assign_at = null,
              updated_at = now() where id = $1`,
      [id],
    );
    return viewFor(db, admin, id);
  }
  const target = await one<{ id: string; is_demo: boolean }>(
    db,
    `select id, is_demo from users where id = $1 and role = 'courier' ${admin.is_demo ? 'and is_demo' : ''}`,
    [courierId],
  );
  if (!target) throw notFound("We couldn't find that courier.");
  if (target.id === order.courier_id) return viewFor(db, admin, id);
  const job = await serviceById(db, order.service_id);
  const [current] = await toViews(db, [order], admin);
  const metres = current?.position?.metres ?? 0;
  const status = order.status === 'placed' ? 'claimed' : order.status;
  const mode = target.is_demo ? 'bot' : 'live';
  const secondsIn = botSecondsAt(job, Math.min(metres, legLengths(job).total));
  try {
    await db.query(
      `update orders set courier_id = $2, mode = $3, status = $4, auto_assign_at = null, updated_at = now(),
              claimed_at = case when $3 = 'bot' then now() - make_interval(secs => $5) else now() end
        where id = $1`,
      [id, target.id, mode, status, secondsIn],
    );
  } catch (error) {
    if (isUniqueViolation(error)) throw conflict('That courier is already on a live job.');
    throw error;
  }
  if (current?.position) {
    const p = current.position;
    await db.query(
      'insert into courier_pings (order_id, courier_id, lat, lng, heading, metres) values ($1, $2, $3, $4, $5, $6)',
      [id, target.id, p.lat, p.lng, p.heading, p.metres],
    );
  }
  return viewFor(db, admin, id);
}

export async function cancel(db: Db, admin: UserRow, id: string): Promise<OrderView> {
  await findOrder(db, id, admin);
  const result = await db.query(
    `update orders set status = 'cancelled', cancelled_at = now(), auto_assign_at = null, updated_at = now()
      where id = $1 and status not in ('delivered', 'cancelled')`,
    [id],
  );
  if (!result.rowCount) throw conflict('This order is already finished.');
  return viewFor(db, admin, id);
}
