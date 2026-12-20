import { routeLength } from './geo';
import { SPEED, fullRoute, jobById, type Order } from './store';

export const STATUS_LABEL: Record<Order['status'], string> = {
  placed: 'Finding your courier',
  to_pickup: 'Courier heading to the store',
  at_pickup: 'Courier collecting your order',
  on_the_way: 'On the way to you',
  arrived: 'Your courier has arrived',
  delivered: 'Delivered',
};

export function etaMinutes(o: Order) {
  const job = jobById(o.jobId);
  const left = routeLength(fullRoute(job)) - o.metres;
  const dwell = o.status === 'placed' || o.status === 'to_pickup' || o.status === 'at_pickup' ? 3 : 0;
  return left / SPEED / 60 + dwell;
}

