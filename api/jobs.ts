// /api/jobs (couriers)
//   GET                                                     open jobs, your live job and today's earnings
//   POST { id, action: 'claim' }                            take a job (atomic: only one courier can win it)
//   POST { id, action: 'status', status, proofNote? }       picked_up, on_the_way, or delivered (note required)
//   POST { id, action: 'ping', lat, lng, heading, metres }  share your location with the customer
//   POST { id, action: 'release' }                          hand a job back before collecting it
import { getPool } from '../server/db';
import { requireUser } from '../server/auth';
import { board, claim, ping, release, updateStatus } from '../server/courier';
import { badRequest, endpoint, json, readBody, requireId, str } from '../server/http';

export const { GET, POST, OPTIONS } = endpoint({
  GET: async (request) => {
    const db = getPool();
    return json(await board(db, await requireUser(db, request, ['courier'])));
  },
  POST: async (request) => {
    const db = getPool();
    const courier = await requireUser(db, request, ['courier']);
    const body = await readBody(request);
    const id = requireId(body.id, 'job');
    const action = str(body, 'action');
    if (action === 'claim') return json({ order: await claim(db, courier, id) });
    if (action === 'status') return json({ order: await updateStatus(db, courier, id, body) });
    if (action === 'ping') return json(await ping(db, courier, id, body));
    if (action === 'release') return json({ order: await release(db, courier, id) });
    throw badRequest('Unknown action.');
  },
});
