// GET /api/catalogue: what can be ordered, each with the delivery fee the server charges for it.
import { getPool } from '../server/db';
import { endpoint, json } from '../server/http';
import { loadServices, toServiceView } from '../server/services';

export const { GET, OPTIONS } = endpoint({
  GET: async () => json({ services: [...(await loadServices(getPool())).values()].map(toServiceView) }),
});
