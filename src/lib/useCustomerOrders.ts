import { useCallback, useState } from 'react';
import { api, errorText } from './api';
import type { OrderPage, OrderView } from './apiTypes';
import { useSession, useSyncedRole } from './session';
import { useDelivery } from './store';
import { fromLocal, fromServer, isFinished, type TrackOrder } from './trackOrder';
import { usePoll } from './usePoll';

export type CustomerOrders = {
  /** True when orders sync with the server; false means they are saved on this phone. */
  synced: boolean;
  live: TrackOrder[];
  past: TrackOrder[];
  loading: boolean;
  error: string;
  /** Places an order and resolves to its id (for the tracking screen). */
  place: (jobId: string) => Promise<string>;
  placing: string | null;
  loadMore: (() => Promise<void>) | null;
  loadingMore: boolean;
};

/** The customer's orders from the server when signed in as a customer, otherwise from this phone. */
export function useCustomerOrders(): CustomerOrders {
  const { token, handleError } = useSession();
  const synced = useSyncedRole() === 'customer';
  const local = useDelivery();
  const [placing, setPlacing] = useState<string | null>(null);
  const [placeError, setPlaceError] = useState('');
  const [older, setOlder] = useState<{ orders: OrderView[]; nextBefore: number | null } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const load = useCallback(
    async () => ({ page: await api<OrderPage>('/api/orders', { token }), at: Date.now() }),
    [token],
  );
  const poll = usePoll(synced ? load : null, 5000, handleError);
  const refresh = poll.refresh;

  const place = useCallback(
    async (jobId: string) => {
      if (!synced) return local.placeOrder(jobId);
      setPlacing(jobId);
      setPlaceError('');
      try {
        const res = await api<{ order: OrderView }>('/api/orders', {
          method: 'POST',
          body: { serviceId: jobId },
          token,
        });
        refresh();
        return res.order.id;
      } catch (e) {
        setPlaceError(errorText(e));
        handleError(e);
        throw e;
      } finally {
        setPlacing(null);
      }
    },
    [synced, local, token, refresh, handleError],
  );

  if (!synced) {
    const all = local.orders.map(fromLocal);
    return {
      synced,
      live: all.filter((o) => !isFinished(o)),
      past: all.filter(isFinished).slice(0, 6),
      loading: !local.loaded,
      error: '',
      place,
      placing: null,
      loadMore: null,
      loadingMore: false,
    };
  }

  const now = poll.data?.at ?? 0;
  const first = poll.data?.page.orders ?? [];
  const seen = new Set(first.map((o) => o.id));
  const all = [...first, ...(older?.orders ?? []).filter((o) => !seen.has(o.id))].map((v) => fromServer(v, now));
  const nextBefore = older ? older.nextBefore : (poll.data?.page.nextBefore ?? null);
  const loadMore = nextBefore
    ? async () => {
        setLoadingMore(true);
        try {
          const page = await api<OrderPage>(`/api/orders?before=${nextBefore}`, { token });
          setOlder((o) => ({ orders: [...(o?.orders ?? []), ...page.orders], nextBefore: page.nextBefore }));
        } catch (e) {
          setPlaceError(errorText(e));
          handleError(e);
        } finally {
          setLoadingMore(false);
        }
      }
    : null;

  return {
    synced,
    live: all.filter((o) => !isFinished(o)),
    past: all.filter(isFinished),
    loading: poll.loading && !poll.data,
    error: placeError || poll.error,
    place,
    placing,
    loadMore,
    loadingMore,
  };
}
