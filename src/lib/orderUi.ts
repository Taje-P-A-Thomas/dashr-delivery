import { routeLength } from './geo';
import { fullRoute, jobById } from './places';
import type { ClientStatus } from './progress';
import { SPEED } from './sim';

export const STATUS_LABEL: Record<ClientStatus | 'cancelled', string> = {
  placed: 'Finding your courier',
  to_pickup: 'Courier heading to the store',
  at_pickup: 'Courier collecting your order',
  on_the_way: 'On the way to you',
  arrived: 'Your courier has arrived',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

/** Real-time minutes left, including a few minutes at the store until the order is collected. */
export function etaMinutes(o: { jobId: string; status: ClientStatus | 'cancelled'; metres: number }) {
  const job = jobById(o.jobId);
  const left = routeLength(fullRoute(job)) - o.metres;
  const dwell = o.status === 'placed' || o.status === 'to_pickup' || o.status === 'at_pickup' ? 3 : 0;
  return left / SPEED / 60 + dwell;
}
