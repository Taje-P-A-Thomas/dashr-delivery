import { Platform } from 'react-native';
import type { ApiErrorBody } from './apiTypes';

/** The live web version; the phone apps talk to its API. */
export const LIVE_WEB_URL = 'https://parcelwise-courier.vercel.app';

/** Same origin on the web (so previews call their own API), the live site on phones. */
export const apiBase = () => (Platform.OS === 'web' ? '' : LIVE_WEB_URL);

const TIMEOUT_MS = 9000;

/** AbortSignal.timeout, with a fallback for JavaScript engines that don't have it yet. */
function timeoutSignal(ms: number): AbortSignal {
  if (typeof AbortSignal.timeout === 'function') return AbortSignal.timeout(ms);
  const controller = new AbortController();
  setTimeout(() => controller.abort(), ms);
  return controller.signal;
}

/** A failed call. `offline` means the server couldn't be reached or has no database: use on-device mode. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly offline: boolean,
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

export const OFFLINE_MESSAGE = 'Offline: saved on this phone';

type Options = { method?: 'GET' | 'POST'; body?: unknown; token?: string | null; timeoutMs?: number };

/** Calls the Parcelwise API. Throws ApiError with words the app can show as they are. */
export async function api<T>(path: string, { method = 'GET', body, token, timeoutMs = TIMEOUT_MS }: Options = {}) {
  const headers: Record<string, string> = { accept: 'application/json' };
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;
  let response: Response;
  try {
    response = await fetch(`${apiBase()}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: timeoutSignal(timeoutMs),
    });
  } catch {
    throw new ApiError(OFFLINE_MESSAGE, 0, true);
  }
  const type = response.headers.get('content-type') ?? '';
  // A dev server or static host without the API answers with HTML: treat it as offline.
  if (!type.includes('application/json')) throw new ApiError(OFFLINE_MESSAGE, response.status, true);
  const data = (await response.json().catch(() => null)) as (T & Partial<ApiErrorBody>) | null;
  if (!response.ok || !data) {
    const offline = response.status === 503 || response.status >= 502;
    const message = offline ? OFFLINE_MESSAGE : (data?.message ?? 'Something went wrong. Try again.');
    throw new ApiError(message, response.status, offline, data?.fields ?? {});
  }
  return data as T;
}

/** The words to show for any error thrown by api(). */
export const errorText = (error: unknown) =>
  error instanceof ApiError ? error.message : 'Something went wrong. Try again.';
