import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError, errorText } from './api';
import type { BoardResponse, Earnings, OrderView } from './apiTypes';
import { jobById } from './places';
import { legLengths, positionAt } from './progress';
import { useSession } from './session';
import { DEMO_FACTOR, SPEED } from './sim';
import type { CourierPhase } from './store';
import { usePoll } from './usePoll';

export type ActiveJob = { orderId: string; jobId: string; phase: CourierPhase; metres: number; payout: number };

export type RemoteCourier = {
  online: boolean;
  setOnline: (v: boolean) => void;
  open: OrderView[];
  boardLoading: boolean;
  active: ActiveJob | null;
  earnings: Earnings;
  claim: (orderId: string) => Promise<void>;
  claiming: string | null;
  /** Moves the job on one step; the last step needs a proof-of-delivery note. */
  advance: (proofNote?: string) => Promise<void>;
  release: () => Promise<void>;
  busy: boolean;
  error: string;
  notice: string;
  autoDrive: boolean;
  setAutoDrive: (v: boolean) => void;
};

/** Where a server job is on the route, as the courier screen's phases. */
export function activeFromView(v: OrderView): ActiveJob {
  const job = jobById(v.serviceId);
  const { pickupAt, total } = legLengths(job);
  const metres = Math.min(v.position?.metres ?? 0, total);
  const phase: CourierPhase =
    v.status === 'claimed'
      ? metres >= pickupAt - 1
        ? 'at_pickup'
        : 'to_pickup'
      : metres >= total - 1
        ? 'at_drop'
        : 'to_drop';
  return { orderId: v.id, jobId: v.serviceId, phase, metres, payout: v.courierPayout };
}

const NO_EARNINGS: Earnings = { today: 0, trips: 0, tips: 0 };
const tap = (style: Haptics.ImpactFeedbackStyle) => Haptics.impactAsync(style).catch(() => {});

/** The courier screen when signed in as a courier: the server's job board, claiming, and live location. */
export function useRemoteCourier(enabled: boolean): RemoteCourier {
  const { token, handleError } = useSession();
  const [online, setOnline] = useState(false);
  const [active, setActive] = useState<ActiveJob | null>(null);
  const [autoDrive, setAutoDrive] = useState(true);
  const [claiming, setClaiming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const changedAt = useRef(0);
  const activeRef = useRef<ActiveJob | null>(null);
  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  const change = useCallback((next: ActiveJob | null) => {
    changedAt.current = Date.now();
    setActive(next);
  }, []);

  const loadBoard = useCallback(async () => {
    const startedAt = Date.now();
    return { board: await api<BoardResponse>('/api/jobs', { token }), startedAt };
  }, [token]);
  const poll = usePoll(enabled ? loadBoard : null, online || active ? 3000 : 15000, handleError);
  const refresh = poll.refresh;

  // Bring the screen in line with the server: resume a job after a reload, or drop one dispatch moved.
  useEffect(() => {
    const data = poll.data;
    if (!data || data.startedAt < changedAt.current) return;
    const server = data.board.active;
    const mine = activeRef.current;
    if (server && (!mine || mine.orderId !== server.id)) {
      change(activeFromView(server));
      setOnline(true);
    } else if (!server && mine) {
      change(null);
      setNotice('That job was moved by dispatch, so it is off your screen.');
    }
  }, [poll.data, change]);

  const post = useCallback(
    async <T>(body: Record<string, unknown>) => api<T>('/api/jobs', { method: 'POST', body, token }),
    [token],
  );

  const sendPing = useCallback(
    async (job: ActiveJob) => {
      const p = positionAt(jobById(job.jobId), job.metres);
      try {
        await post({
          id: job.orderId,
          action: 'ping',
          lat: p.pos[0],
          lng: p.pos[1],
          heading: p.heading,
          metres: job.metres,
        });
      } catch (e) {
        if (e instanceof ApiError && [403, 404, 409].includes(e.status)) {
          change(null);
          setNotice('That job is no longer yours.');
          refresh();
        }
        handleError(e);
      }
    },
    [post, change, refresh, handleError],
  );
  const pingRef = useRef(sendPing);
  useEffect(() => {
    pingRef.current = sendPing;
  }, [sendPing]);

  // Auto-drive moves the courier along the route at demo speed.
  const moving = active && autoDrive && (active.phase === 'to_pickup' || active.phase === 'to_drop');
  useEffect(() => {
    if (!moving) return;
    const t = setInterval(() => {
      setActive((a) => {
        if (!a) return a;
        const { pickupAt, total } = legLengths(jobById(a.jobId));
        const target = a.phase === 'to_pickup' ? pickupAt : total;
        const metres = Math.min(target, a.metres + SPEED * DEMO_FACTOR * 0.25);
        if (metres < target) return { ...a, metres };
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        return { ...a, metres, phase: a.phase === 'to_pickup' ? 'at_pickup' : 'at_drop' };
      });
    }, 250);
    return () => clearInterval(t);
  }, [moving]);

  // The customer sees the courier through these pings (every 2 seconds while on a job).
  const hasJob = !!active;
  useEffect(() => {
    if (!hasJob) return;
    const t = setInterval(() => {
      if (activeRef.current) pingRef.current(activeRef.current);
    }, 2000);
    return () => clearInterval(t);
  }, [hasJob]);

  const run = useCallback(
    async (fn: () => Promise<void>) => {
      setBusy(true);
      setError('');
      setNotice('');
      try {
        await fn();
      } catch (e) {
        setError(errorText(e));
        handleError(e);
        refresh();
      } finally {
        setBusy(false);
      }
    },
    [handleError, refresh],
  );

  const claim = useCallback(
    async (orderId: string) => {
      setClaiming(orderId);
      await run(async () => {
        const res = await post<{ order: OrderView }>({ id: orderId, action: 'claim' });
        change(activeFromView(res.order));
        tap(Haptics.ImpactFeedbackStyle.Heavy);
      });
      setClaiming(null);
    },
    [run, post, change],
  );

  const advance = useCallback(
    async (proofNote?: string) => {
      const a = activeRef.current;
      if (!a) return;
      const { pickupAt, total } = legLengths(jobById(a.jobId));
      await run(async () => {
        if (a.phase === 'to_pickup') {
          const next = { ...a, phase: 'at_pickup' as const, metres: pickupAt };
          change(next);
          await sendPing(next);
        } else if (a.phase === 'at_pickup') {
          await post({ id: a.orderId, action: 'status', status: 'picked_up' });
          change({ ...a, phase: 'to_drop' });
        } else if (a.phase === 'to_drop') {
          const next = { ...a, phase: 'at_drop' as const, metres: total };
          change(next);
          await sendPing(next);
        } else {
          await post({ id: a.orderId, action: 'status', status: 'delivered', proofNote });
          change(null);
          setNotice(`Delivered · J$${a.payout.toLocaleString()} added to today`);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          refresh();
        }
        tap(Haptics.ImpactFeedbackStyle.Medium);
      });
    },
    [run, change, sendPing, post, refresh],
  );

  const release = useCallback(async () => {
    const a = activeRef.current;
    if (!a) return;
    await run(async () => {
      await post({ id: a.orderId, action: 'release' });
      change(null);
      setNotice('Job handed back to the board.');
      refresh();
    });
  }, [run, post, change, refresh]);

  return {
    online,
    setOnline,
    open: poll.data?.board.open ?? [],
    boardLoading: poll.loading && !poll.data,
    active,
    earnings: poll.data?.board.earnings ?? NO_EARNINGS,
    claim,
    claiming,
    advance,
    release,
    busy,
    error: error || poll.error,
    notice,
    autoDrive,
    setAutoDrive,
  };
}
