import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, ApiError } from './api';
import type { AuthResponse, Role, UserView } from './apiTypes';

const KEY = 'parcelwise:session:v1';

/** checking → online (server reachable) or offline (on-device mode). */
export type ServerState = 'checking' | 'online' | 'offline';

type SignUp = { email: string; password: string; name: string; role: 'customer' | 'courier' };

type Session = {
  user: UserView | null;
  token: string | null;
  server: ServerState;
  /** True when signed in and the server answers: orders and jobs sync with Parcelwise. */
  synced: boolean;
  signIn: (email: string, password: string) => Promise<UserView>;
  signUp: (input: SignUp) => Promise<UserView>;
  demo: (role: Role) => Promise<UserView>;
  signOut: () => Promise<void>;
  /** Call when an API call fails: a 401 signs out, an offline error switches to on-device mode. */
  handleError: (error: unknown) => void;
  recheck: () => void;
};

const Ctx = createContext<Session | null>(null);

type Saved = { token: string; user: UserView };

export function SessionProvider({ children }: { children: ReactNode }) {
  const [saved, setSaved] = useState<Saved | null>(null);
  const [server, setServer] = useState<ServerState>('checking');
  const [check, setCheck] = useState(0);

  const store = useCallback(async (next: Saved | null) => {
    setSaved(next);
    if (next) await AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
    else await AsyncStorage.removeItem(KEY).catch(() => {});
  }, []);

  // On start: restore the saved session, then ask the server who it belongs to (or just whether it's up).
  useEffect(() => {
    let live = true;
    (async () => {
      let current: Saved | null = null;
      try {
        const raw = await AsyncStorage.getItem(KEY);
        current = raw ? (JSON.parse(raw) as Saved) : null;
      } catch {
        current = null;
      }
      if (live && current) setSaved(current);
      try {
        if (current) {
          const me = await api<{ user: UserView }>('/api/auth', { token: current.token });
          if (live) await store({ token: current.token, user: me.user });
        } else {
          await api('/api/health');
        }
        if (live) setServer('online');
      } catch (error) {
        if (!live) return;
        if (error instanceof ApiError && error.status === 401) {
          await store(null);
          setServer('online');
        } else setServer('offline');
      }
    })();
    return () => {
      live = false;
    };
  }, [check, store]);

  const finish = useCallback(
    async (res: AuthResponse) => {
      await store({ token: res.token, user: res.user });
      setServer('online');
      return res.user;
    },
    [store],
  );

  const signIn = useCallback(
    async (email: string, password: string) =>
      finish(await api<AuthResponse>('/api/auth', { method: 'POST', body: { action: 'signin', email, password } })),
    [finish],
  );
  const signUp = useCallback(
    async (input: SignUp) =>
      finish(await api<AuthResponse>('/api/auth', { method: 'POST', body: { action: 'signup', ...input } })),
    [finish],
  );
  const demo = useCallback(
    async (role: Role) =>
      finish(await api<AuthResponse>('/api/auth', { method: 'POST', body: { action: 'demo', role } })),
    [finish],
  );
  const signOut = useCallback(async () => {
    const token = saved?.token;
    await store(null);
    if (token) await api('/api/auth', { method: 'POST', body: { action: 'signout' }, token }).catch(() => {});
  }, [saved?.token, store]);

  const handleError = useCallback(
    (error: unknown) => {
      if (!(error instanceof ApiError)) return;
      if (error.status === 401) store(null).catch(() => {});
      else if (error.offline) setServer('offline');
    },
    [store],
  );
  const recheck = useCallback(() => {
    setServer('checking');
    setCheck((n) => n + 1);
  }, []);

  const value = useMemo<Session>(
    () => ({
      user: saved?.user ?? null,
      token: saved?.token ?? null,
      server,
      synced: server === 'online' && !!saved,
      signIn,
      signUp,
      demo,
      signOut,
      handleError,
      recheck,
    }),
    [saved, server, signIn, signUp, demo, signOut, handleError, recheck],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSession outside SessionProvider');
  return v;
}

/** The signed-in role when the server is reachable, else null (the app then runs on the device). */
export function useSyncedRole(): Role | null {
  const { synced, user } = useSession();
  return synced && user ? user.role : null;
}
