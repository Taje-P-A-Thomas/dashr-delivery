// /api/order
//   GET ?id=<order id>                          one order with the courier's latest position (polled by tracking)
//   POST { id, action: 'cancel' }               cancel before a courier takes it
//   POST { id, action: 'rate', rating: 1-5 }    rate the courier after delivery
import { getPool } from '../server/db';
import { requireUser } from '../server/auth';
import { badRequest, endpoint, json, queryParam, readBody, requireId, str } from '../server/http';
import { cancelOrder, getOrder, rateOrder } from '../server/orders';

export const { GET, POST, OPTIONS } = endpoint({
  GET: async (request) => {
    const db = getPool();
    const user = await requireUser(db, request);
    return json({ order: await getOrder(db, user, requireId(queryParam(request, 'id'))) });
  },
  POST: async (request) => {
    const db = getPool();
    const user = await requireUser(db, request, ['customer']);
    const body = await readBody(request);
    const id = requireId(body.id);
    const action = str(body, 'action');
    if (action === 'cancel') return json({ order: await cancelOrder(db, user, id) });
    if (action === 'rate') return json({ order: await rateOrder(db, user, id, body.rating) });
    throw badRequest('Unknown action.');
  },
});
