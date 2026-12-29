/**
 * Keeps the shared demo accounts tidy, since every visitor uses them: old demo orders are trimmed,
 * stale open ones are closed, and a demo courier's job left half-done is finished by a demo courier.
 */
import type { Db } from './db';

/** Delivered or cancelled demo orders kept for the history list. */
export const DEMO_HISTORY_KEEP = 40;

export async function tidyDemo(db: Db): Promise<void> {
  // A demo job a visitor walked away from goes to the server's demo courier, which finishes it straight away.
  await db.query(
    `update orders o set mode = 'bot', claimed_at = now() - interval '1 hour', updated_at = now()
       from users k
      where k.id = o.courier_id and k.is_demo and o.mode = 'live'
        and o.status in ('claimed', 'picked_up', 'on_the_way') and o.updated_at < now() - interval '15 minutes'`,
  );
  // Demo orders still open after two hours are closed.
  await db.query(
    `update orders o set status = 'cancelled', cancelled_at = now(), updated_at = now(), auto_assign_at = null
       from users c
      where c.id = o.customer_id and c.is_demo and o.status = 'placed' and o.placed_at < now() - interval '2 hours'`,
  );
  // Only the newest finished demo orders are kept.
  await db.query(
    `delete from orders where id in (
       select o.id from orders o join users c on c.id = o.customer_id
        where c.is_demo and o.status in ('delivered', 'cancelled')
        order by o.placed_at desc offset $1)`,
    [DEMO_HISTORY_KEEP],
  );
}
