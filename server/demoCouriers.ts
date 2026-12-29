/**
 * The demo couriers that keep the concept alive when nobody is driving: an order nobody claims within
 * 20 seconds goes to one of them, and their jobs move on with time (demo speed), checked on each read.
 */
import { botState, SERVER_STATUSES, type ServerStatus } from '../src/lib/progress';
import { rows, type Db } from './db';
import { loadServices } from './services';

/** How long a customer's order waits on the job board before a demo courier takes it. */
export const AUTO_ASSIGN_SECONDS = 20;
export const BOT_PROOF_NOTE = 'Handed to the customer at the door (demo courier).';

const rank = (s: ServerStatus) => SERVER_STATUSES.indexOf(s);

/** Gives every overdue unclaimed order to a demo courier. */
export async function autoAssignDue(db: Db): Promise<number> {
  const result = await db.query(
    `update orders o
        set courier_id = b.id, status = 'claimed', mode = 'bot', claimed_at = now(), updated_at = now(),
            auto_assign_at = null
       from (select id from users where is_demo and role = 'courier' order by random() limit 1) b
      where o.status = 'placed' and o.auto_assign_at is not null and o.auto_assign_at <= now()`,
  );
  return result.rowCount ?? 0;
}

/** Saves the status each demo courier's job has reached. Statuses only ever move forward. */
export async function syncBotOrders(db: Db, now = Date.now()): Promise<number> {
  const active = await rows<{ id: string; service_id: string; status: ServerStatus; claimed_at: Date }>(
    db,
    `select id, service_id, status, claimed_at from orders
      where mode = 'bot' and status in ('claimed', 'picked_up', 'on_the_way') and claimed_at is not null
      order by claimed_at limit 100`,
  );
  if (!active.length) return 0;
  const services = await loadServices(db);
  let moved = 0;
  for (const o of active) {
    const job = services.get(o.service_id);
    if (!job) continue;
    const next = botState(job, (now - o.claimed_at.getTime()) / 1000).status;
    if (rank(next) <= rank(o.status)) continue;
    const result = await db.query(
      `update orders set status = $2, updated_at = now(),
              picked_up_at = case when $2 <> 'claimed' then coalesce(picked_up_at, now()) else picked_up_at end,
              delivered_at = case when $2 = 'delivered' then now() else delivered_at end,
              proof_note = case when $2 = 'delivered' then coalesce(proof_note, $4) else proof_note end
        where id = $1 and status = $3 and mode = 'bot'`,
      [o.id, next, o.status, BOT_PROOF_NOTE],
    );
    moved += result.rowCount ?? 0;
  }
  return moved;
}

/** Run before any read that shows orders, so what the app sees is current. */
export async function tick(db: Db): Promise<void> {
  await autoAssignDue(db);
  await syncBotOrders(db);
}
