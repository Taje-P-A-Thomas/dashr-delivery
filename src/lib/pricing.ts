import { routeLength } from './geo';
import type { Job } from './places';
import { SPEED } from './sim';

/** Tips a customer can pick, in JMD. The server only accepts these. */
export const TIP_CHOICES = [0, 100, 200, 300, 500] as const;

/** Flat start fee by kind, then per-kilometre rates for each leg (JMD). */
const BASE: Record<Job['kind'], number> = { food: 520, parcel: 160, grocery: 450 };
const PER_KM_DROP = 100;
const PER_KM_PICKUP = 40;
const MIN_FEE = 300;
/** The courier keeps this share of the fee, plus every dollar of the tip. */
export const COURIER_SHARE = 0.8;

export type Quote = {
  fee: number;
  tip: number;
  total: number;
  courierPayout: number;
  /** Metres from pickup to drop-off. */
  distanceM: number;
  /** Metres the courier rides to reach the pickup. */
  pickupM: number;
  /** Real-time minutes for the whole trip, including a few minutes at the store. */
  minutes: number;
};

const round10 = (n: number) => Math.round(n / 10) * 10;

export const isTipChoice = (tip: unknown): tip is number =>
  typeof tip === 'number' && (TIP_CHOICES as readonly number[]).includes(tip);

/** The price of a delivery. The app shows it; the server works it out again and only trusts its own answer. */
export function quote(job: Job, tip: number = job.tip): Quote {
  const distanceM = routeLength(job.toDrop);
  const pickupM = routeLength(job.toPickup);
  const fee = Math.max(
    MIN_FEE,
    round10(BASE[job.kind] + (distanceM / 1000) * PER_KM_DROP + (pickupM / 1000) * PER_KM_PICKUP),
  );
  const safeTip = isTipChoice(tip) ? tip : 0;
  return {
    fee,
    tip: safeTip,
    total: fee + safeTip,
    courierPayout: round10(fee * COURIER_SHARE) + safeTip,
    distanceM: Math.round(distanceM),
    pickupM: Math.round(pickupM),
    minutes: (distanceM + pickupM) / SPEED / 60 + 3,
  };
}

export const money = (jmd: number) => `J$${jmd.toLocaleString()}`;
