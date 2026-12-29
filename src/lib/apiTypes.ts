/** Shapes the Parcelwise API sends and the app reads. Shared by server/ and src/ so both stay in step. */
import type { ServerStatus } from './progress';

export type Role = 'customer' | 'courier' | 'admin';
export const DEMO_ROLES: readonly Role[] = ['customer', 'courier', 'admin'];

export type UserView = {
  id: string;
  email: string;
  name: string;
  role: Role;
  isDemo: boolean;
};

export type AuthResponse = { token: string; user: UserView };

export type CourierView = {
  id: string;
  name: string;
  vehicle: string;
  plate: string;
  rating: number;
  /** Index into the avatar gradients, so each courier keeps one colour. */
  gradient: number;
};

export type PositionView = { metres: number; lat: number; lng: number; heading: number; at: number };

export type OrderView = {
  id: string;
  serviceId: string;
  status: ServerStatus;
  /** "bot" orders are driven by a demo courier on the server; "live" ones by a signed-in courier. */
  mode: 'live' | 'bot';
  fee: number;
  tip: number;
  total: number;
  courierPayout: number;
  distanceM: number;
  note: string | null;
  proofNote: string | null;
  rating: number | null;
  placedAt: number;
  claimedAt: number | null;
  pickedUpAt: number | null;
  deliveredAt: number | null;
  cancelledAt: number | null;
  /** When an unclaimed order goes to a demo courier, if no one claims it first. */
  autoAssignAt: number | null;
  isSample: boolean;
  customerName: string;
  courier: CourierView | null;
  position: PositionView | null;
};

export type ServiceView = {
  id: string;
  kind: 'food' | 'parcel' | 'grocery';
  title: string;
  merchant: string;
  pickupName: string;
  dropName: string;
  fee: number;
  suggestedTip: number;
  distanceM: number;
  minutes: number;
};

export type OrderPage = { orders: OrderView[]; nextBefore: number | null };

export type Earnings = { today: number; trips: number; tips: number };

export type BoardResponse = { open: OrderView[]; active: OrderView | null; earnings: Earnings };

export type DispatchCourier = CourierView & { isDemo: boolean; activeJobs: number };

export type DispatchResponse = {
  jobs: OrderView[];
  couriers: DispatchCourier[];
  counts: { open: number; moving: number; deliveredToday: number };
  /** True for the demo dispatcher, who only sees and changes demo orders. */
  sandboxed: boolean;
};

export type ApiErrorBody = { error: string; message: string; fields?: Record<string, string> };
