/**
 * The delivery catalogue as the server knows it: read from the services table (seeded from src/lib/places.ts)
 * and kept in memory per function instance, since it only changes when the app is redeployed.
 */
import type { ServiceView } from '../src/lib/apiTypes';
import type { LatLng } from '../src/lib/geo';
import type { Job } from '../src/lib/places';
import { quote } from '../src/lib/pricing';
import { rows, type Db } from './db';
import { notFound } from './http';

type ServiceRow = {
  id: string;
  kind: Job['kind'];
  title: string;
  merchant: string;
  items: string[];
  pickup_name: string;
  drop_name: string;
  to_pickup: LatLng[];
  to_drop: LatLng[];
  suggested_tip: number;
};

let cache: Map<string, Job> | null = null;

const toJob = (r: ServiceRow): Job => ({
  id: r.id,
  kind: r.kind,
  title: r.title,
  merchant: r.merchant,
  items: r.items,
  pickupName: r.pickup_name,
  dropName: r.drop_name,
  toPickup: r.to_pickup,
  toDrop: r.to_drop,
  tip: r.suggested_tip,
});

export async function loadServices(db: Db): Promise<Map<string, Job>> {
  if (!cache) {
    const list = await rows<ServiceRow>(
      db,
      `select id, kind, title, merchant, items, pickup_name, drop_name, to_pickup, to_drop, suggested_tip
         from services order by sort, id`,
    );
    cache = new Map(list.map((r) => [r.id, toJob(r)]));
  }
  return cache;
}

export async function serviceById(db: Db, id: unknown): Promise<Job> {
  const job = typeof id === 'string' ? (await loadServices(db)).get(id) : undefined;
  if (!job) throw notFound("We couldn't find that delivery option.");
  return job;
}

export const resetServiceCache = () => {
  cache = null;
};

export function toServiceView(job: Job): ServiceView {
  const q = quote(job);
  return {
    id: job.id,
    kind: job.kind,
    title: job.title,
    merchant: job.merchant,
    pickupName: job.pickupName,
    dropName: job.dropName,
    fee: q.fee,
    suggestedTip: job.tip,
    distanceM: q.distanceM,
    minutes: q.minutes,
  };
}
