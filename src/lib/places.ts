import type { LatLng } from './geo';

/** Concept data around Kingston, Jamaica. Merchants are made up; roads are approximate. */
export type Job = {
  id: string;
  kind: 'food' | 'parcel' | 'grocery';
  title: string;
  merchant: string;
  items: string[];
  pickupName: string;
  dropName: string;
  /** courier start → pickup */
  toPickup: LatLng[];
  /** pickup → drop-off */
  toDrop: LatLng[];
  /** Suggested tip in JMD; the delivery fee itself is worked out from the route (see pricing.ts). */
  tip: number;
};

export const CITY_CENTER: LatLng = [18.0135, -76.7745];

export const jobs: Job[] = [
  {
    id: 'j-food',
    kind: 'food',
    title: 'Jerk chicken bowl ×2',
    merchant: 'Island Bowl Kitchen',
    items: ['Jerk chicken bowl ×2', 'Sorrel (large)'],
    pickupName: 'Island Bowl Kitchen · Hope Rd',
    dropName: 'Office · Knutsford Blvd, New Kingston',
    toPickup: [
      [18.012, -76.7976],
      [18.0122, -76.7958],
      [18.0124, -76.794],
      [18.0126, -76.7922],
      [18.0128, -76.7905],
      [18.013, -76.789],
      [18.0131, -76.7874],
    ],
    toDrop: [
      [18.0131, -76.7874],
      [18.0124, -76.7868],
      [18.0118, -76.7862],
      [18.0108, -76.7856],
      [18.0097, -76.785],
      [18.0086, -76.7851],
      [18.0075, -76.7853],
      [18.0066, -76.7855],
      [18.0058, -76.7856],
    ],
    tip: 300,
  },
  {
    id: 'j-parcel',
    kind: 'parcel',
    title: 'Document envelope',
    merchant: 'Liguanea Print Hub',
    items: ['Printed thesis (bound)', 'A4 envelope'],
    pickupName: 'Liguanea Print Hub · Liguanea',
    dropName: 'Campus gate · Old Hope Rd, Papine',
    toPickup: [
      [18.017, -76.783],
      [18.018, -76.7802],
      [18.019, -76.7775],
      [18.0199, -76.7745],
      [18.0208, -76.7715],
    ],
    toDrop: [
      [18.0208, -76.7715],
      [18.0213, -76.769],
      [18.0216, -76.7665],
      [18.0215, -76.7628],
      [18.0214, -76.759],
      [18.0213, -76.756],
      [18.0212, -76.753],
      [18.0209, -76.7502],
      [18.0205, -76.7475],
      [18.0196, -76.746],
      [18.0186, -76.7445],
    ],
    tip: 0,
  },
  {
    id: 'j-grocery',
    kind: 'grocery',
    title: 'Weekly groceries',
    merchant: 'FreshCart Market',
    items: ['Bananas', 'Callaloo', 'Hardo bread', 'Ackee (can) ×2', 'Coconut water ×6'],
    pickupName: 'FreshCart Market · Hope Rd',
    dropName: 'Apartment · Mona Rd, Mona',
    toPickup: [
      [18.0208, -76.7715],
      [18.0213, -76.769],
      [18.0218, -76.7665],
    ],
    toDrop: [
      [18.0218, -76.7665],
      [18.0212, -76.768],
      [18.0205, -76.7695],
      [18.019, -76.769],
      [18.017, -76.7685],
      [18.0148, -76.7668],
      [18.0125, -76.765],
      [18.011, -76.762],
      [18.0095, -76.759],
      [18.0082, -76.7555],
      [18.007, -76.752],
      [18.0065, -76.75],
      [18.006, -76.748],
    ],
    tip: 500,
  },
];

export const couriers = [
  { name: 'Andre Campbell', vehicle: 'Honda PCX · scooter', plate: 'PZ 2041', rating: 4.9, gradient: 0 },
  { name: 'Kerry-Ann Lewis', vehicle: 'Toyota Axio · car', plate: '7712 KX', rating: 4.8, gradient: 1 },
  { name: 'Dwayne Brown', vehicle: 'Yamaha NMAX · scooter', plate: 'PX 9930', rating: 4.95, gradient: 2 },
];

/** Both legs as one line: courier start → pickup → drop-off, without repeating the pickup point. */
export const fullRoute = (j: Job): LatLng[] => [...j.toPickup, ...j.toDrop.slice(1)];
export const jobById = (id: string) => jobs.find((j) => j.id === id)!;
export const findJob = (id: string): Job | undefined => jobs.find((j) => j.id === id);
export const pickupPoint = (j: Job): LatLng => j.toPickup[j.toPickup.length - 1];

/** "Ackee (can) ×2" counts as 2, so the item count matches the list. */
export function itemCount(items: string[]) {
  return items.reduce((n, it) => n + (Number(/×\s*(\d+)\s*$/.exec(it)?.[1]) || 1), 0);
}
