// /api/auth
//   GET                         the signed-in user (Authorization: Bearer <token>)
//   POST { action: 'signup', email, password, name, role }   create an account and sign in
//   POST { action: 'signin', email, password }                sign in (10 tries per network per 10 minutes)
//   POST { action: 'demo', role: 'customer' | 'courier' | 'admin' }   one-tap demo account
//   POST { action: 'signout' }                                ends this session
import { getPool } from '../server/db';
import {
  checkRateLimit,
  demoSignIn,
  requireUser,
  signIn,
  signOut,
  signUp,
  toUserView,
  validateSignUp,
} from '../server/auth';
import { tidyDemo } from '../server/demoTidy';
import { badRequest, clientKey, endpoint, json, readBody, str } from '../server/http';

export const { GET, POST, OPTIONS } = endpoint({
  GET: async (request) => json({ user: toUserView(await requireUser(getPool(), request)) }),
  POST: async (request) => {
    const db = getPool();
    const body = await readBody(request);
    const action = str(body, 'action');
    if (action === 'signout') {
      await signOut(db, request);
      return json({ ok: true });
    }
    if (action === 'signup') {
      const input = validateSignUp(body);
      await checkRateLimit(db, clientKey(request), 'signup');
      return json(await signUp(db, input), 201);
    }
    if (action === 'signin') {
      await checkRateLimit(db, clientKey(request), 'signin');
      return json(await signIn(db, body.email, body.password));
    }
    if (action === 'demo') {
      await checkRateLimit(db, clientKey(request), 'demo');
      await tidyDemo(db);
      return json(await demoSignIn(db, body.role));
    }
    throw badRequest('Unknown action.');
  },
});
