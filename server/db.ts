/**
 * Postgres access for the Vercel functions. One small pool per function instance, created on first use
 * from DATABASE_URL (a free Neon database on Vercel, local Postgres in tests). Every query is parameterised.
 */
import pg from 'pg';

/** Anything that can run a query: the pool itself or a client inside a transaction. */
export type Db = Pick<pg.Pool, 'query'> | pg.PoolClient;

let pool: pg.Pool | null = null;

export const databaseUrl = () => process.env.DATABASE_URL ?? '';
export const isConfigured = () => databaseUrl().length > 0;

const isLocal = (url: string) => /@(localhost|127\.0\.0\.1|\[::1\])(:|\/)/.test(url);

export function getPool(): pg.Pool {
  if (!pool) {
    const url = databaseUrl();
    pool = new pg.Pool({
      connectionString: url,
      max: 3,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 6_000,
      ssl: isLocal(url) ? false : { rejectUnauthorized: true },
    });
    // An idle client that drops (Neon suspends idle computes) must not crash the function.
    pool.on('error', () => {});
  }
  return pool;
}

/** Runs one query and returns its rows. */
export async function rows<T extends pg.QueryResultRow>(db: Db, text: string, values: unknown[] = []): Promise<T[]> {
  const result = await db.query<T>(text, values);
  return result.rows;
}

/** Runs one query and returns its first row, or null. */
export async function one<T extends pg.QueryResultRow>(
  db: Db,
  text: string,
  values: unknown[] = [],
): Promise<T | null> {
  const result = await db.query<T>(text, values);
  return result.rows[0] ?? null;
}

/** Runs `fn` inside a transaction, rolling back if it throws. */
export async function transaction<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query('begin');
    const result = await fn(client);
    await client.query('commit');
    return result;
  } catch (error) {
    await client.query('rollback').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

/** Closes the pool (tests call this so node:test can exit). */
export async function closePool() {
  const p = pool;
  pool = null;
  if (p) await p.end();
}

/** Postgres error code for a unique constraint, e.g. a courier already holding a live job. */
export const UNIQUE_VIOLATION = '23505';
export const isUniqueViolation = (error: unknown) =>
  typeof error === 'object' && error !== null && (error as { code?: string }).code === UNIQUE_VIOLATION;
