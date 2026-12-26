import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { type LatLng, pointAt, routeLength } from './geo';
import { notify, setupNotifications } from './notify';
import { couriers, jobs, type Job } from './places';

export const SPEED = 7; // metres per second (~25 km/h through town)
export const DEMO_FACTOR = 8; // the demo plays 8x faster than real life
const DWELL = 5; // seconds at the pickup (demo time)

export type OrderStatus = 'placed' | 'to_pickup' | 'at_pickup' | 'on_the_way' | 'arrived' | 'delivered';
export type Order = {
  id: string;
  jobId: string;
  status: OrderStatus;
  placedAt: number;
  metres: number;
  dwell: number;
  courier: number;
  rating?: number;
  deliveredAt?: number;
};

export type CourierPhase = 'to_pickup' | 'at_pickup' | 'to_drop' | 'at_drop';
export type CourierJob = { jobId: string; phase: CourierPhase; metres: number; acceptedAt: number };
export type Offer = { jobId: string; expiresAt: number };

export const fullRoute = (j: Job): LatLng[] => [...j.toPickup, ...j.toDrop.slice(1)];
export const jobById = (id: string) => jobs.find((j) => j.id === id)!;

type Store = {
  orders: Order[];
  placeOrder: (jobId: string) => string;
  confirmDelivery: (id: string) => void;
  rate: (id: string, stars: number) => void;
  online: boolean;
  setOnline: (v: boolean) => void;
  offer: Offer | null;
  acceptOffer: () => void;
  declineOffer: () => void;
  active: CourierJob | null;
  advanceCourier: () => void;
  earnings: { today: number; trips: number; tips: number };
  autoDrive: boolean;
  loaded: boolean;
  setAutoDrive: (v: boolean) => void;
};

const Ctx = createContext<Store | null>(null);

/** Moves an in-flight order on by the seconds the app was closed, so a reload keeps the delivery where it should be. */
function catchUp(o: Order, seconds: number): Order {
  if (o.status === 'delivered' || o.status === 'arrived' || seconds <= 0) return o;
  const job = jobById(o.jobId);
  if (!job) return o;
  const pickupAt = routeLength(job.toPickup);
  const total = routeLength(fullRoute(job));
  let { metres, dwell } = o;
  let status: OrderStatus = o.status;
  let left = seconds;
  if (status === 'placed') status = 'to_pickup';
  if (status === 'to_pickup') {
    const need = (pickupAt - metres) / (SPEED * DEMO_FACTOR);
    if (left < need) return { ...o, status, metres: metres + left * SPEED * DEMO_FACTOR };
    left -= need;
    metres = pickupAt;
    status = 'at_pickup';
    dwell = 0;
  }
  if (status === 'at_pickup') {
    const need = DWELL - dwell;
    if (left < need) return { ...o, status, metres, dwell: dwell + left };
    left -= need;
    status = 'on_the_way';
  }
  if (status === 'on_the_way') {
    const need = (total - metres) / (SPEED * DEMO_FACTOR);
    if (left < need) return { ...o, status, metres: metres + left * SPEED * DEMO_FACTOR, dwell };
    metres = total;
    status = 'arrived';
  }
  return { ...o, status, metres, dwell };
}
const KEY = 'parcelwise:v1';

export function DeliveryProvider({ children }: { children: ReactNode }) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [online, setOnlineState] = useState(false);
  const [offer, setOffer] = useState<Offer | null>(null);
  const [active, setActive] = useState<CourierJob | null>(null);
  const [earnings, setEarnings] = useState({ today: 0, trips: 0, tips: 0 });
  const [autoDrive, setAutoDrive] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const lastJob = useRef(-1);

  useEffect(() => {
    setupNotifications();
    AsyncStorage.getItem(KEY).then((raw) => {
      if (raw) {
        try {
          const s = JSON.parse(raw);
          // every order comes back; one still on its way catches up on the time the app was closed
          const away = Math.max(0, (Date.now() - (s.savedAt || Date.now())) / 1000);
          setOrders((s.orders || []).map((o: Order) => catchUp(o, away)));
          if (s.earnings) setEarnings(s.earnings);
        } catch {
          /* fresh start */
        }
      }
      setLoaded(true);
    });
  }, []);

  useEffect(() => {
    if (loaded) AsyncStorage.setItem(KEY, JSON.stringify({ orders, earnings, savedAt: Date.now() })).catch(() => {});
  }, [orders, earnings, loaded]);

  // ---- customer simulation ------------------------------------------------
  useEffect(() => {
    const t = setInterval(() => {
      setOrders((list) => {
        let changed = false;
        const next = list.map((o) => {
          if (o.status === 'delivered' || o.status === 'arrived') return o;
          const job = jobById(o.jobId);
          const pickupAt = routeLength(job.toPickup);
          const total = routeLength(fullRoute(job));
          const step = SPEED * DEMO_FACTOR * 0.25;
          let { metres, dwell } = o;
          let status: OrderStatus = o.status;
          if (status === 'placed') {
            if (Date.now() - o.placedAt > 3500) status = 'to_pickup';
          } else if (status === 'to_pickup') {
            metres = Math.min(pickupAt, metres + step);
            if (metres >= pickupAt) {
              status = 'at_pickup';
              dwell = 0;
            }
          } else if (status === 'at_pickup') {
            dwell += 0.25;
            if (dwell >= DWELL) status = 'on_the_way';
          } else if (status === 'on_the_way') {
            metres = Math.min(total, metres + step);
            if (metres >= total) status = 'arrived';
          }
          if (status !== o.status) {
            changed = true;
            announce(status, job, o.courier);
          }
          if (metres !== o.metres || dwell !== o.dwell) changed = true;
          return { ...o, status, metres, dwell };
        });
        return changed ? next : list;
      });
    }, 250);
    return () => clearInterval(t);
  }, []);

  const placeOrder = useCallback((jobId: string) => {
    const id = 'o' + Date.now().toString(36);
    setOrders((l) => [
      {
        id,
        jobId,
        status: 'placed',
        placedAt: Date.now(),
        metres: 0,
        dwell: 0,
        courier: Math.floor(Math.random() * couriers.length),
      },
      ...l,
    ]);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    return id;
  }, []);

  const confirmDelivery = useCallback((id: string) => {
    setOrders((l) => l.map((o) => (o.id === id ? { ...o, status: 'delivered', deliveredAt: Date.now() } : o)));
  }, []);
  const rate = useCallback(
    (id: string, stars: number) => setOrders((l) => l.map((o) => (o.id === id ? { ...o, rating: stars } : o))),
    [],
  );

  // ---- courier simulation -------------------------------------------------
  useEffect(() => {
    if (!online || active || offer) return;
    const t = setTimeout(() => {
      lastJob.current = (lastJob.current + 1) % jobs.length;
      const j = jobs[lastJob.current];
      setOffer({ jobId: j.id, expiresAt: Date.now() + 20000 });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      notify('New delivery request', `${j.merchant} · J$${(j.fee + j.tip).toLocaleString()}`);
    }, 3500);
    return () => clearTimeout(t);
  }, [online, active, offer]);

  useEffect(() => {
    if (!offer) return;
    const t = setTimeout(() => setOffer(null), Math.max(0, offer.expiresAt - Date.now()));
    return () => clearTimeout(t);
  }, [offer]);

  useEffect(() => {
    if (!active || !autoDrive || (active.phase !== 'to_pickup' && active.phase !== 'to_drop')) return;
    const t = setInterval(() => {
      setActive((a) => {
        if (!a) return a;
        const job = jobById(a.jobId);
        const target = a.phase === 'to_pickup' ? routeLength(job.toPickup) : routeLength(fullRoute(job));
        const metres = Math.min(target, a.metres + SPEED * DEMO_FACTOR * 0.25);
        if (metres >= target) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          return { ...a, metres, phase: a.phase === 'to_pickup' ? 'at_pickup' : 'at_drop' };
        }
        return { ...a, metres };
      });
    }, 250);
    return () => clearInterval(t);
  }, [active?.phase, autoDrive]);

  const acceptOffer = useCallback(() => {
    if (!offer) return;
    setActive({ jobId: offer.jobId, phase: 'to_pickup', metres: 0, acceptedAt: Date.now() });
    setOffer(null);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
  }, [offer]);
  const declineOffer = useCallback(() => setOffer(null), []);

  const advanceCourier = useCallback(() => {
    setActive((a) => {
      if (!a) return a;
      const job = jobById(a.jobId);
      if (a.phase === 'to_pickup') return { ...a, phase: 'at_pickup', metres: routeLength(job.toPickup) };
      if (a.phase === 'at_pickup') return { ...a, phase: 'to_drop' };
      if (a.phase === 'to_drop') return { ...a, phase: 'at_drop', metres: routeLength(fullRoute(job)) };
      setEarnings((e) => ({ today: e.today + job.fee + job.tip, trips: e.trips + 1, tips: e.tips + job.tip }));
      return null;
    });
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  }, []);

  const setOnline = useCallback((v: boolean) => {
    setOnlineState(v);
    if (!v) setOffer(null);
  }, []);

  const value = useMemo(
    () => ({
      orders,
      placeOrder,
      confirmDelivery,
      rate,
      online,
      setOnline,
      offer,
      acceptOffer,
      declineOffer,
      active,
      advanceCourier,
      earnings,
      autoDrive,
      setAutoDrive,
      loaded,
    }),
    [
      orders,
      placeOrder,
      confirmDelivery,
      rate,
      online,
      setOnline,
      offer,
      acceptOffer,
      declineOffer,
      active,
      advanceCourier,
      earnings,
      autoDrive,
      loaded,
    ],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

function announce(status: OrderStatus, job: Job, courier: number) {
  const name = couriers[courier].name.split(' ')[0];
  const text: Partial<Record<OrderStatus, [string, string]>> = {
    to_pickup: ['Courier assigned', `${name} is heading to ${job.merchant}`],
    at_pickup: ['At the pickup', `${name} is collecting your order`],
    on_the_way: ['On the way 🛵', `${name} picked up your order`],
    arrived: ['Your courier is here', `${name} has arrived at ${job.dropName.split(' · ')[0]}`],
  };
  const t = text[status];
  if (t) {
    notify(t[0], t[1]);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  }
}

export function useDelivery() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useDelivery outside provider');
  return v;
}

export function courierPosition(o: Order) {
  return pointAt(fullRoute(jobById(o.jobId)), o.metres);
}
