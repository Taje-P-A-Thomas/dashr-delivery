// GET /api/health: whether the server and its database are reachable. The app calls it to choose between
// syncing with the server and its on-device mode.
import { getPool } from '../server/db';
import { endpoint, json } from '../server/http';

export const { GET, OPTIONS } = endpoint({
  GET: async () => {
    await getPool().query('select 1');
    return json({ ok: true });
  },
});
