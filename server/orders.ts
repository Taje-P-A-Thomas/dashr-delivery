/**
 * Customer side: place an order (the server prices it), read one, page through history, cancel, rate.
 */
import type { OrderPage, OrderView } from '../src/lib/apiTypes';
import { isTipChoice, quote } from '../src/lib/pricing';
import { one, type Db } from './db';
import { badRequest, conflict, forbidden, notFound } from './http';
import type { UserRow } from './auth';
import { AUTO_ASSIGN_SECONDS, tick } from './demoCouriers';
import { tidyDemo } from './demoTidy';
import { findOrder, selectOrders, toViews } from './orderView';
import { serviceById } from './services';

/** Live orders a customer may have at once. The shared demo customer gets more, and the oldest makes room. */
export const MAX_ACTIVE = 3;
export const MAX_ACTIVE_DEMO = 6;
export const PAGE_SIZE = 20;

const cleanNote = (value: unknown): string | null => {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') throw badRequest('The note must be text.', { note: 'The note must be text.' });
  const note = value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  if (note.length > 140) throw badRequest('Keep the note to 140 characters.', { note: 'Keep it to 140 characters.' });
  return note || null;
};

async function activeCount(db: Db, customerId: string): Promise<number> {
  const row = await one<{ n: string }>(
    db,
    `select count(*)::text as n from orders where customer_id = $1 and status not in ('delivered', 'cancelled')`,
    [customerId],
  );
  return Number(row?.n ?? 0);
}

export async function placeOrder(db: Db, user: UserRow, body: Record<string, unknown>): Promise<OrderView> {
  if (user.role !== 'customer') throw forbidden('Only customer accounts can place orders.');
  const job = await serviceById(db, body.serviceId);
  const tip = body.tip === undefined ? job.tip : body.tip;
  if (!isTipChoice(tip)) throw badRequest('Choose one of the tip amounts.', { tip: 'Choose one of the tip amounts.' });
  const note = cleanNote(body.note);
  if (user.is_demo) {
    await tidyDemo(db);
    if ((await activeCount(db, user.id)) >= MAX_ACTIVE_DEMO) {
      await db.query(
        `update orders set status = 'cancelled', cancelled_at = now(), updated_at = now()
          where id = (select id from orders where customer_id = $1 and status not in ('delivered', 'cancelled')
                       order by placed_at limit 1)`,
        [user.id],
      );
    }
  } else if ((await activeCount(db, user.id)) >= MAX_ACTIVE) {
    throw conflict(`You can have ${MAX_ACTIVE} deliveries on the go at once. Wait for one to arrive first.`);
  }
  const q = quote(job, tip);
  const row = await one<{ id: string }>(
    db,
    `insert into orders (customer_id, service_id, fee, tip, total, courier_payout, distance_m, note, auto_assign_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, now() + make_interval(secs => $9)) returning id`,
    [user.id, job.id, q.fee, q.tip, q.total, q.courierPayout, q.distanceM, note, AUTO_ASSIGN_SECONDS],
  );
  if (!row) throw new Error('insert returned nothing');
  return getOrder(db, user, row.id);
}

export async function getOrder(db: Db, user: UserRow, id: string): Promise<OrderView> {
  await tick(db);
  const [view] = await toViews(db, [await findOrder(db, id, user)], user);
  if (!view) throw notFound("We couldn't find that order.");
  return view;
}

/** A user's own orders (as customer, or jobs as courier), newest first, PAGE_SIZE at a time. */
export async function listOrders(db: Db, user: UserRow, before: number | null): Promise<OrderPage> {
  await tick(db);
  const column = user.role === 'courier' ? 'o.courier_id' : 'o.customer_id';
  const cutoff = before && Number.isFinite(before) ? new Date(before) : new Date('9999-01-01');
  const list = await selectOrders(
    db,
    `where ${column} = $1 and o.placed_at < $2 order by o.placed_at desc, o.id desc limit $3`,
    [user.id, cutoff, PAGE_SIZE + 1],
  );
  const page = list.slice(0, PAGE_SIZE);
  const last = page[page.length - 1];
  return {
    orders: await toViews(db, page, user),
    nextBefore: list.length > PAGE_SIZE && last ? last.placed_at.getTime() : null,
  };
}

/** A customer can cancel until a courier takes the job. */
export async function cancelOrder(db: Db, user: UserRow, id: string): Promise<OrderView> {
  const order = await findOrder(db, id, user);
  if (order.customer_id !== user.id) throw notFound("We couldn't find that order.");
  const result = await db.query(
    `update orders set status = 'cancelled', cancelled_at = now(), updated_at = now(), auto_assign_at = null
      where id = $1 and customer_id = $2 and status = 'placed'`,
    [id, user.id],
  );
  if (!result.rowCount) throw conflict('A courier already has this order, so it can no longer be cancelled.');
  return getOrder(db, user, id);
}

export async function rateOrder(db: Db, user: UserRow, id: string, stars: unknown): Promise<OrderView> {
  if (typeof stars !== 'number' || !Number.isInteger(stars) || stars < 1 || stars > 5) {
    throw badRequest('Pick 1 to 5 stars.', { rating: 'Pick 1 to 5 stars.' });
  }
  const order = await findOrder(db, id, user);
  if (order.customer_id !== user.id) throw notFound("We couldn't find that order.");
  const result = await db.query(
    `update orders set rating = $3, updated_at = now() where id = $1 and customer_id = $2 and status = 'delivered'`,
    [id, user.id, stars],
  );
  if (!result.rowCount) throw conflict('You can rate the courier once the order is delivered.');
  return getOrder(db, user, id);
}
