export type LatLng = [number, number];

const R = 6371000;
const rad = (d: number) => (d * Math.PI) / 180;

export function distance(a: LatLng, b: LatLng) {
  const dLat = rad(b[0] - a[0]);
  const dLng = rad(b[1] - a[1]);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

export function bearing(a: LatLng, b: LatLng) {
  const y = Math.sin(rad(b[1] - a[1])) * Math.cos(rad(b[0]));
  const x =
    Math.cos(rad(a[0])) * Math.sin(rad(b[0])) - Math.sin(rad(a[0])) * Math.cos(rad(b[0])) * Math.cos(rad(b[1] - a[1]));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export function routeLength(route: LatLng[]) {
  let d = 0;
  for (let i = 1; i < route.length; i++) d += distance(route[i - 1], route[i]);
  return d;
}

/** Position and heading at a given distance (metres) along a route. */
export function pointAt(route: LatLng[], metres: number): { pos: LatLng; heading: number; index: number } {
  let left = Math.max(0, metres);
  for (let i = 1; i < route.length; i++) {
    const seg = distance(route[i - 1], route[i]);
    if (left <= seg || i === route.length - 1) {
      const t = seg === 0 ? 0 : Math.min(1, left / seg);
      const a = route[i - 1];
      const b = route[i];
      return { pos: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], heading: bearing(a, b), index: i };
    }
    left -= seg;
  }
  return { pos: route[route.length - 1], heading: 0, index: route.length - 1 };
}

/** The part of a route still ahead of a point (for drawing the remaining line). */
export function remaining(route: LatLng[], metres: number): LatLng[] {
  const p = pointAt(route, metres);
  return [p.pos, ...route.slice(p.index)];
}

export const fmtDistance = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);
export const fmtMinutes = (min: number) => (min < 1 ? '< 1 min' : `${Math.round(min)} min`);
