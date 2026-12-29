// /api/dispatch (dispatchers)
//   GET                                                   every live job, the couriers and today's counts
//   POST { id, action: 'reassign', courierId | null }     give a job to a courier, or back to the board (null)
//   POST { id, action: 'cancel' }                         cancel a job
import { getPool } from '../server/db';
import { requireUser } from '../server/auth';
import { cancel, overview, reassign } from '../server/dispatch';
import { badRequest, endpoint, json, readBody, requireId, str } from '../server/http';

export const { GET, POST, OPTIONS } = endpoint({
  GET: async (request) => {
    const db = getPool();
    return json(await overview(db, await requireUser(db, request, ['admin'])));
  },
  POST: async (request) => {
    const db = getPool();
    const admin = await requireUser(db, request, ['admin']);
    const body = await readBody(request);
    const id = requireId(body.id);
    const action = str(body, 'action');
    if (action === 'reassign') {
      const courierId = body.courierId === null ? null : requireId(body.courierId, 'courier');
      return json({ order: await reassign(db, admin, id, courierId) });
    }
    if (action === 'cancel') return json({ order: await cancel(db, admin, id) });
    throw badRequest('Unknown action.');
  },
});
