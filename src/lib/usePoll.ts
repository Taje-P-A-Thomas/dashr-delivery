import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { errorText } from './api';

export type Poll<T> = {
  data: T | null;
  error: string;
  loading: boolean;
  refresh: () => Promise<void>;
  setData: (next: T) => void;
};

/**
 * Loads `load` now and again every `everyMs` while enabled and the app is in the foreground, until
 * `stopWhen` says the data is final (a delivered order, say). Errors go to `onError` (so a session can
 * sign out or go offline) and to `error` for the screen.
 */
export function usePoll<T>(
  load: (() => Promise<T>) | null,
  everyMs: number,
  onError?: (error: unknown) => void,
  stopWhen?: (data: T) => boolean,
): Poll<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [settled, setSettled] = useState(false);
  const enabled = !!load;
  const loadRef = useRef(load);
  const errorRef = useRef(onError);
  const stopRef = useRef(stopWhen);
  const stopped = useRef(false);
  useEffect(() => {
    loadRef.current = load;
    errorRef.current = onError;
    stopRef.current = stopWhen;
  });
  const busy = useRef(false);

  const refresh = useCallback(async () => {
    const fn = loadRef.current;
    if (!fn || busy.current) return;
    busy.current = true;
    try {
      const next = await fn();
      stopped.current = !!stopRef.current?.(next);
      setData(next);
      setError('');
    } catch (e) {
      setError(errorText(e));
      errorRef.current?.(e);
    } finally {
      busy.current = false;
      setSettled(true);
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    refresh();
    const timer = setInterval(() => {
      if (AppState.currentState === 'active' && !stopped.current) refresh();
    }, everyMs);
    return () => clearInterval(timer);
  }, [enabled, everyMs, refresh]);

  const replace = useCallback((next: T) => {
    stopped.current = !!stopRef.current?.(next);
    setData(next);
  }, []);

  return { data, error, loading: enabled && !settled, refresh, setData: replace };
}
