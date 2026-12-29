// /api/orders
//   GET ?before=<ms>                      your orders (customer) or jobs (courier), newest first, 20 a page
//   POST { serviceId, tip?, note? }       place an order; the server works out the price
import { getPool } from '../server/db';
import { requireUser } from '../server/auth';
import { endpoint, json, queryParam, readBody } from '../server/http';
import { listOrders, placeOrder } from '../server/orders';

export const { GET, POST, OPTIONS } = endpoint({
  GET: async (request) => {
    const db = getPool();
    const user = await requireUser(db, request);
    const before = Number(queryParam(request, 'before'));
    return json(await listOrders(db, user, Number.isFinite(before) && before > 0 ? before : null));
  },
  POST: async (request) => {
    const db = getPool();
    const user = await requireUser(db, request, ['customer']);
    return json({ order: await placeOrder(db, user, await readBody(request)) }, 201);
  },
});
