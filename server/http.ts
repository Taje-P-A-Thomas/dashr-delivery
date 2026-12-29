/**
 * Small helpers shared by the api/ functions: JSON replies, CORS for the phone apps, body parsing with a
 * size cap, typed errors with friendly messages, and one wrapper that turns any failure into a clean reply.
 */
import { createHash } from 'node:crypto';
import type { ApiErrorBody } from '../src/lib/apiTypes';
import { isConfigured } from './db';
import { ensureSchema } from './schema';

const HEADERS: Record<string, string> = {
  'cache-control': 'no-store',
  // The phone apps call the live site from outside a browser; the web version calls its own origin.
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type, authorization',
  'access-control-expose-headers': 'retry-after',
};

/** An error the caller can act on: the status code and the words the app shows. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields?: Record<string, string>,
    readonly retryAfter?: number,
  ) {
    super(message);
  }
}

export const badRequest = (message: string, fields?: Record<string, string>) =>
  new HttpError(400, 'invalid', message, fields);
export const unauthorized = (message = 'Please sign in again.') => new HttpError(401, 'unauthorized', message);
export const forbidden = (message = "Your account can't do that.") => new HttpError(403, 'forbidden', message);
export const notFound = (message = "We couldn't find that.") => new HttpError(404, 'not_found', message);
export const conflict = (message: string) => new HttpError(409, 'conflict', message);

export function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...HEADERS, 'content-type': 'application/json; charset=utf-8', ...extra },
  });
}

const MAX_BODY = 16 * 1024;

/** Reads a JSON object body, refusing anything large or malformed. */
export async function readBody(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text();
  if (text.length > MAX_BODY) throw badRequest('That request is too large.');
  if (!text.trim()) return {};
  try {
    const value: unknown = JSON.parse(text);
    if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>;
  } catch {
    /* fall through */
  }
  throw badRequest('The request body must be a JSON object.');
}

/** The caller's address as Vercel reports it; only a short hash of it is ever stored. */
export function clientKey(request: Request): string {
  const real = request.headers.get('x-real-ip')?.trim();
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  const address = real || forwarded || 'unknown';
  return createHash('sha256').update(address).digest('base64url').slice(0, 16);
}

export const bearerToken = (request: Request) => {
  const header = request.headers.get('authorization') ?? '';
  const match = /^Bearer\s+([A-Za-z0-9_-]{20,200})$/.exec(header.trim());
  return match ? match[1] : null;
};

export const queryParam = (request: Request, name: string) => new URL(request.url).searchParams.get(name);

type Handler = (request: Request) => Promise<Response>;

/** Wraps a handler: answers CORS preflight, 503 when there is no database, and turns errors into JSON. */
export function endpoint(handlers: { GET?: Handler; POST?: Handler }) {
  const run = async (request: Request): Promise<Response> => {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: HEADERS });
    const handler = request.method === 'GET' ? handlers.GET : request.method === 'POST' ? handlers.POST : undefined;
    if (!handler) return json({ error: 'method', message: 'Method not allowed.' }, 405);
    if (!isConfigured()) {
      const body: ApiErrorBody = { error: 'offline', message: 'The server has no database yet.' };
      return json(body, 503);
    }
    try {
      await ensureSchema();
      return await handler(request);
    } catch (error) {
      if (error instanceof HttpError) {
        const body: ApiErrorBody = { error: error.code, message: error.message, fields: error.fields };
        const extra: Record<string, string> = error.retryAfter ? { 'retry-after': String(error.retryAfter) } : {};
        return json(body, error.status, extra);
      }
      // Only the error's kind is logged: never bodies, passwords or tokens.
      console.error('api error', error instanceof Error ? error.name : typeof error);
      return json({ error: 'server', message: 'Something went wrong on our side. Try again.' }, 500);
    }
  };
  return { GET: run, POST: run, OPTIONS: run };
}

/** Reads a string field, trimmed, or undefined if missing. */
export const str = (body: Record<string, unknown>, key: string) =>
  typeof body[key] === 'string' ? (body[key] as string).trim() : undefined;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Order and user ids are UUIDs; anything else is a 404 before it reaches the database. */
export function requireId(value: unknown, what = 'order'): string {
  if (typeof value === 'string' && UUID.test(value)) return value.toLowerCase();
  throw notFound(`We couldn't find that ${what}.`);
}
