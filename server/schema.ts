/**
 * Creates the tables on first use (every statement is idempotent) and seeds the sample catalogue and
 * the demo accounts. Runs once per function instance, under an advisory lock so two cold starts can't race.
 */
import { couriers, jobs } from '../src/lib/places';
import { getPool, type Db } from './db';

const SCHEMA = `
create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  name text not null,
  role text not null check (role in ('customer', 'courier', 'admin')),
  password_hash text,
  password_salt text,
  is_demo boolean not null default false,
  vehicle text,
  plate text,
  seed_rating numeric(3, 2),
  avatar int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists sessions (
  token_hash text primary key,
  user_id uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists sessions_user_idx on sessions (user_id);
create index if not exists sessions_expiry_idx on sessions (expires_at);

create table if not exists auth_rate_hits (
  bucket text primary key,
  hits int not null,
  at timestamptz not null default now()
);

create table if not exists services (
  id text primary key,
  kind text not null check (kind in ('food', 'parcel', 'grocery')),
  title text not null,
  merchant text not null,
  items jsonb not null,
  pickup_name text not null,
  drop_name text not null,
  to_pickup jsonb not null,
  to_drop jsonb not null,
  suggested_tip int not null check (suggested_tip >= 0),
  sort int not null default 0
);

create table if not exists orders (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references users(id) on delete cascade,
  service_id text not null references services(id),
  courier_id uuid references users(id) on delete set null,
  status text not null default 'placed'
    check (status in ('placed', 'claimed', 'picked_up', 'on_the_way', 'delivered', 'cancelled')),
  mode text not null default 'live' check (mode in ('live', 'bot')),
  fee int not null check (fee >= 0),
  tip int not null check (tip >= 0),
  total int not null,
  courier_payout int not null check (courier_payout >= 0),
  distance_m int not null check (distance_m >= 0),
  note text check (char_length(note) <= 140),
  proof_note text check (char_length(proof_note) <= 200),
  rating int check (rating between 1 and 5),
  is_sample boolean not null default false,
  auto_assign_at timestamptz,
  placed_at timestamptz not null default now(),
  claimed_at timestamptz,
  picked_up_at timestamptz,
  delivered_at timestamptz,
  cancelled_at timestamptz,
  updated_at timestamptz not null default now(),
  check (total = fee + tip),
  check (status = 'placed' or status = 'cancelled' or courier_id is not null),
  check (status <> 'delivered' or proof_note is not null)
);
create index if not exists orders_customer_idx on orders (customer_id, placed_at desc);
create index if not exists orders_courier_idx on orders (courier_id, placed_at desc);
create index if not exists orders_open_idx on orders (placed_at) where status = 'placed';
create index if not exists orders_active_idx on orders (status) where status in ('claimed', 'picked_up', 'on_the_way');
-- A signed-in courier holds at most one live job; this is what makes claiming atomic.
create unique index if not exists orders_one_live_job_idx on orders (courier_id)
  where mode = 'live' and status in ('claimed', 'picked_up', 'on_the_way');

create table if not exists courier_pings (
  id bigserial primary key,
  order_id uuid not null references orders(id) on delete cascade,
  courier_id uuid not null references users(id) on delete cascade,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  heading real not null default 0,
  metres real not null check (metres >= 0),
  at timestamptz not null default now()
);
create index if not exists courier_pings_order_idx on courier_pings (order_id, id desc);
`;

export const DEMO_CUSTOMER_EMAIL = 'demo-customer@parcelwise.example';
export const DEMO_ADMIN_EMAIL = 'demo-dispatcher@parcelwise.example';
export const demoCourierEmail = (i: number) => `demo-courier-${i + 1}@parcelwise.example`;

async function seed(db: Db) {
  for (const [i, j] of jobs.entries()) {
    await db.query(
      `insert into services (id, kind, title, merchant, items, pickup_name, drop_name, to_pickup, to_drop, suggested_tip, sort)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       on conflict (id) do update set kind = excluded.kind, title = excluded.title, merchant = excluded.merchant,
         items = excluded.items, pickup_name = excluded.pickup_name, drop_name = excluded.drop_name,
         to_pickup = excluded.to_pickup, to_drop = excluded.to_drop, suggested_tip = excluded.suggested_tip,
         sort = excluded.sort`,
      [
        j.id,
        j.kind,
        j.title,
        j.merchant,
        JSON.stringify(j.items),
        j.pickupName,
        j.dropName,
        JSON.stringify(j.toPickup),
        JSON.stringify(j.toDrop),
        j.tip,
        i,
      ],
    );
  }
  const demoUser = `insert into users (email, name, role, is_demo, vehicle, plate, seed_rating, avatar)
    values ($1, $2, $3, true, $4, $5, $6, $7)
    on conflict (email) do update set name = excluded.name, role = excluded.role, is_demo = true,
      vehicle = excluded.vehicle, plate = excluded.plate, seed_rating = excluded.seed_rating, avatar = excluded.avatar`;
  await db.query(demoUser, [DEMO_CUSTOMER_EMAIL, 'Demo customer', 'customer', null, null, null, 3]);
  await db.query(demoUser, [DEMO_ADMIN_EMAIL, 'Demo dispatcher', 'admin', null, null, null, 4]);
  for (const [i, c] of couriers.entries()) {
    await db.query(demoUser, [demoCourierEmail(i), c.name, 'courier', c.vehicle, c.plate, c.rating, c.gradient]);
  }
}

let ready: Promise<void> | null = null;

/** Makes sure the schema and seed data exist. Cheap after the first call in an instance. */
export function ensureSchema(): Promise<void> {
  ready ||= (async () => {
    const client = await getPool().connect();
    try {
      await client.query('begin');
      await client.query('select pg_advisory_xact_lock(724501)');
      await client.query(SCHEMA);
      await seed(client);
      await client.query('commit');
    } catch (error) {
      await client.query('rollback').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  })().catch((error: unknown) => {
    ready = null; // try again on the next request
    throw error;
  });
  return ready;
}

/** Forgets that the schema was checked (tests drop and recreate tables). */
export const resetSchemaCache = () => {
  ready = null;
};
