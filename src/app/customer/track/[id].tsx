import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { ActionButton } from '../../../components/ActionButton';
import { ModeBanner } from '../../../components/ModeBanner';
import { ErrorState, Loading } from '../../../components/StateViews';
import { TrackView } from '../../../components/track/TrackView';
import { api, errorText } from '../../../lib/api';
import type { OrderView } from '../../../lib/apiTypes';
import { useSession } from '../../../lib/session';
import { useDelivery, type Order } from '../../../lib/store';
import { fromLocal, fromServer } from '../../../lib/trackOrder';
import { usePoll } from '../../../lib/usePoll';

/** Tracks an order: one saved on this phone, or one on the server (polled every 2 seconds). */
export default function Track() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { orders, loaded } = useDelivery();
  const local = orders.find((o) => o.id === id);
  if (!loaded) return <Loading label="Loading your order" />;
  if (local) return <LocalTrack order={local} />;
  return <RemoteTrack id={String(id)} />;
}

function useBack() {
  const router = useRouter();
  return useCallback(() => (router.canGoBack() ? router.back() : router.replace('/customer')), [router]);
}

function LocalTrack({ order }: { order: Order }) {
  const back = useBack();
  const { confirmDelivery, rate } = useDelivery();
  return (
    <TrackView
      order={fromLocal(order)}
      onBack={back}
      onConfirm={() => confirmDelivery(order.id)}
      onRate={(n) => rate(order.id, n)}
      banner={<ModeBanner role="customer" />}
    />
  );
}

type Loaded = { order: OrderView; offset: number };
const isFinal = (d: Loaded) => d.order.status === 'delivered' || d.order.status === 'cancelled';

function RemoteTrack({ id }: { id: string }) {
  const back = useBack();
  const router = useRouter();
  const { token, handleError } = useSession();
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async (): Promise<Loaded> => {
    const sent = Date.now();
    const res = await api<{ order: OrderView }>(`/api/order?id=${encodeURIComponent(id)}`, { token });
    const at = res.order.position?.at;
    // server clock minus phone clock, measured at the middle of the round trip
    return { order: res.order, offset: at ? at - (sent + Date.now()) / 2 : 0 };
  }, [id, token]);

  const poll = usePoll<Loaded>(token ? load : null, 2000, handleError, isFinal);
  const data = poll.data;
  const view = useMemo(() => (data ? fromServer(data.order, now, data.offset) : null), [data, now]);

  // A demo courier's position is worked out on the phone four times a second, so it glides between polls.
  const status = data?.order.status;
  const gliding =
    data?.order.mode === 'bot' && (status === 'claimed' || status === 'picked_up' || status === 'on_the_way');
  const ticking = gliding || status === 'placed';
  useEffect(() => {
    if (!ticking) return;
    const t = setInterval(() => setNow(Date.now()), gliding ? 250 : 1000);
    return () => clearInterval(t);
  }, [ticking, gliding]);

  const act = async (body: Record<string, unknown>) => {
    setBusy(true);
    setActionError('');
    try {
      const res = await api<{ order: OrderView }>('/api/order', { method: 'POST', body: { id, ...body }, token });
      poll.setData({ order: res.order, offset: data?.offset ?? 0 });
    } catch (e) {
      setActionError(errorText(e));
      handleError(e);
    } finally {
      setBusy(false);
    }
  };

  if (!token) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24 }}>
        <ErrorState message="Sign in to see this order. Orders made while signed out stay on the phone that made them." />
        <ActionButton label="Sign in" onPress={() => router.push('/account')} />
      </View>
    );
  }
  if (!view) {
    if (poll.loading) return <Loading label="Loading your order" />;
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 12 }}>
        <ErrorState message={poll.error || "This order isn't available any more."} onRetry={poll.refresh} />
        <ActionButton label="Back to orders" tone="neutral" onPress={() => router.replace('/customer')} />
      </View>
    );
  }
  return (
    <TrackView
      order={view}
      now={now}
      onBack={back}
      onRate={(n) => act({ action: 'rate', rating: n })}
      onCancel={() => act({ action: 'cancel' })}
      busy={busy}
      error={actionError || poll.error}
      banner={<ModeBanner role="customer" />}
    />
  );
}
