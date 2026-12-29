/**
 * Courier side: the job board, claiming a job (atomic: two couriers can never take the same one),
 * status updates with a proof-of-delivery note, location pings, handing a job back, and today's earnings.
 */
import type { BoardResponse, Earnings, OrderView } from '../src/lib/apiTypes';
import { quote } from '../src/lib/pricing';
import { ACTIVE_STATUSES, LEFT_PICKUP_M, legLengths, positionAt, type ServerStatus } from '../src/lib/progress';
import { isUniqueViolation, one, type Db } from './db';
import { badRequest, conflict, forbidden, notFound } from './http';
import type { UserRow } from './auth';
import { tick } from './demoCouriers';
import { tidyDemo } from './demoTidy';
import { findOrder, selectOrders, toViews, type OrderRow } from './orderView';
import { DEMO_CUSTOMER_EMAIL } from './schema';
import { loadServices, serviceById } from './services';

/** Earnings count from midnight in Kingston. */
const TODAY = `date_trunc('day', now() at time zone 'America/Jamaica') at time zone 'America/Jamaica'`;

async function earnings(db: Db, courierId: string): Promise<Earnings> {
  const row = await one<{ today: string; trips: string; tips: string }>(
    db,
    `select coalesce(sum(courier_payout), 0)::text as today, count(*)::text as trips, coalesce(sum(tip), 0)::text as tips
       from orders where courier_id = $1 and status = 'delivered' and delivered_at >= ${TODAY}`,
    [courierId],
  );
  return { today: Number(row?.today ?? 0), trips: Number(row?.trips ?? 0), tips: Number(row?.tips ?? 0) };
}

/** When the board is empty, a sample job from the demo customer appears, so a courier always has one to try. */
async function addSampleJob(db: Db): Promise<void> {
  const services = [...(await loadServices(db)).values()];
  const job = services[Math.floor(Math.random() * services.length)];
  if (!job) return;
  const q = quote(job);
  await db.query(
    `insert into orders (customer_id, service_id, fee, tip, total, courier_payout, distance_m, is_sample)
     select id, $2, $3, $4, $5, $6, $7, true from users where email = $1
      and (select count(*) from orders where status = 'placed' and is_sample) < 3`,
    [DEMO_CUSTOMER_EMAIL, job.id, q.fee, q.tip, q.total, q.courierPayout, q.distanceM],
  );
}

const activeWhere = `where o.courier_id = $1 and o.mode = 'live' and o.status in ('claimed', 'picked_up', 'on_the_way')`;

export async function board(db: Db, courier: UserRow): Promise<BoardResponse> {
  if (courier.is_demo && Math.random() < 0.2) await tidyDemo(db);
  await tick(db);
  const [activeRow] = await selectOrders(db, `${activeWhere} limit 1`, [courier.id]);
  const openWhere = `where o.status = 'placed' order by o.placed_at limit 20`;
  let open = await selectOrders(db, openWhere, []);
  if (!activeRow && !open.length) {
    await addSampleJob(db);
    open = await selectOrders(db, openWhere, []);
  }
  const [active] = activeRow ? await toViews(db, [activeRow], courier) : [null];
  return { open: await toViews(db, open, courier), active: active ?? null, earnings: await earnings(db, courier.id) };
}

async function ownLiveJob(db: Db, courier: UserRow, id: string): Promise<OrderRow> {
  const order = await findOrder(db, id, courier);
  if (order.courier_id !== courier.id || order.mode !== 'live')
    throw forbidden("This job isn't assigned to you any more.");
  return order;
}

async function viewFor(db: Db, courier: UserRow, id: string): Promise<OrderView> {
  const [view] = await toViews(db, [await findOrder(db, id, courier)], courier);
  if (!view) throw notFound("We couldn't find that job.");
  return view;
}

async function addPing(db: Db, order: Pick<OrderRow, 'id' | 'service_id'>, courierId: string, metres: number) {
  const job = await serviceById(db, order.service_id);
  const p = positionAt(job, metres);
  await db.query(
    'insert into courier_pings (order_id, courier_id, lat, lng, heading, metres) values ($1, $2, $3, $4, $5, $6)',
    [order.id, courierId, p.pos[0], p.pos[1], p.heading, metres],
  );
}

export async function claim(db: Db, courier: UserRow, id: string): Promise<OrderView> {
  let claimed: { id: string; service_id: string } | null;
  try {
    claimed = await one<{ id: string; service_id: string }>(
      db,
      `update orders set courier_id = $2, status = 'claimed', mode = 'live', claimed_at = now(), updated_at = now(),
              auto_assign_at = null
        where id = $1 and status = 'placed' returning id, service_id`,
      [id, courier.id],
    );
  } catch (error) {
    if (isUniqueViolation(error)) throw conflict('Finish your current delivery before you claim another.');
    throw error;
  }
  if (!claimed) {
    const current = await one<{ status: ServerStatus }>(db, 'select status from orders where id = $1', [id]);
    if (!current) throw notFound("We couldn't find that job.");
    throw conflict(
      current.status === 'cancelled' ? 'The customer cancelled this order.' : 'Another courier just claimed this job.',
    );
  }
  await addPing(db, claimed, courier.id, 0);
  return viewFor(db, courier, id);
}

/** Which status each update may come from. */
const FROM: Partial<Record<ServerStatus, ServerStatus[]>> = {
  picked_up: ['claimed'],
  on_the_way: ['picked_up'],
  delivered: ['picked_up', 'on_the_way'],
};

export async function updateStatus(
  db: Db,
  courier: UserRow,
  id: string,
  body: Record<string, unknown>,
): Promise<OrderView> {
  const status = body.status as ServerStatus;
  const from = FROM[status];
  if (!from) throw badRequest('Choose picked up, on the way or delivered.');
  let proof: string | null = null;
  if (status === 'delivered') {
    proof = typeof body.proofNote === 'string' ? body.proofNote.trim() : '';
    if (proof.length < 3 || proof.length > 200) {
      const message = 'Add a short proof-of-delivery note (3 to 200 characters).';
      throw badRequest(message, { proofNote: message });
    }
  }
  const order = await ownLiveJob(db, courier, id);
  const result = await db.query(
    `update orders set status = $3, updated_at = now(),
            picked_up_at = case when $3 = 'picked_up' then now() else picked_up_at end,
            delivered_at = case when $3 = 'delivered' then now() else delivered_at end,
            proof_note = coalesce($4, proof_note)
      where id = $1 and courier_id = $2 and mode = 'live' and status = any($5::text[])`,
    [id, courier.id, status, proof, from],
  );
  if (!result.rowCount) throw conflict(`This job is already ${order.status.replace(/_/g, ' ')}.`);
  if (status === 'delivered') {
    const job = await serviceById(db, order.service_id);
    await addPing(db, order, courier.id, legLengths(job).total);
  }
  return viewFor(db, courier, id);
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Stores where the courier is. The customer's tracking screen polls for the latest one. */
export async function ping(db: Db, courier: UserRow, id: string, body: Record<string, unknown>) {
  const { lat, lng, heading, metres } = body;
  if (!finite(lat) || !finite(lng) || !finite(metres) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || metres < 0) {
    throw badRequest('That location is not valid.');
  }
  const order = await ownLiveJob(db, courier, id);
  if (!ACTIVE_STATUSES.includes(order.status))
    throw conflict('This job is finished, so its location is no longer shared.');
  if (order.ping_at && Date.now() - order.ping_at.getTime() < 800) return { stored: false, status: order.status };
  const job = await serviceById(db, order.service_id);
  const { pickupAt, total } = legLengths(job);
  const along = Math.min(metres, total);
  await db.query(
    'insert into courier_pings (order_id, courier_id, lat, lng, heading, metres) values ($1, $2, $3, $4, $5, $6)',
    [id, courier.id, lat, lng, finite(heading) ? heading % 360 : 0, along],
  );
  let status = order.status;
  // Leaving the store with the order means it's on the way: the server moves it on from the location.
  if (status === 'picked_up' && along > pickupAt + LEFT_PICKUP_M) status = 'on_the_way';
  await db.query(`update orders set status = $2, updated_at = now() where id = $1 and status = $3`, [
    id,
    status,
    order.status,
  ]);
  if (Math.random() < 0.05) {
    await db.query(
      `delete from courier_pings where order_id = $1 and id < (select max(id) - 200 from courier_pings where order_id = $1)`,
      [id],
    );
  }
  return { stored: true, status };
}

/** A courier can hand a job back before collecting it; a customer's order then waits for the next courier. */
export async function release(db: Db, courier: UserRow, id: string): Promise<OrderView> {
  await ownLiveJob(db, courier, id);
  const result = await db.query(
    `update orders set status = 'placed', courier_id = null, claimed_at = null, updated_at = now(),
            auto_assign_at = case when is_sample then null else now() + interval '20 seconds' end
      where id = $1 and courier_id = $2 and status = 'claimed'`,
    [id, courier.id],
  );
  if (!result.rowCount) throw conflict("You've collected this order, so finish the delivery instead.");
  return viewFor(db, courier, id);
}
