import type { MapMarker, MapState } from '../components/LiveMap';
import { pointAt, remaining, type LatLng } from './geo';
import { fullRoute, type Job } from './places';
import type { CourierPhase } from './store';

const PHASE_COLOR: Record<CourierPhase, string> = {
  to_pickup: '#F59E0B',
  at_pickup: '#F59E0B',
  to_drop: '#22D3EE',
  at_drop: '#34D399',
};

const CITY: LatLng[] = [
  [18.0236, -76.7995],
  [18.0038, -76.744],
];

/** What the courier's map shows: the city, a job being offered, or the job being driven. */
export function courierMap({
  job,
  active,
  me,
  recenter,
}: {
  job: Job | null;
  active: { phase: CourierPhase; metres: number; jobId: string } | null;
  me: LatLng | null;
  recenter: number;
}): MapState {
  const markers: MapMarker[] = me ? [{ id: 'me', pos: me, kind: 'user' }] : [];
  if (!job) {
    return {
      markers,
      fit: { key: 'city', points: CITY },
      ...(recenter && me ? { recenter, recenterTarget: 'me' } : {}),
    };
  }
  const route = fullRoute(job);
  markers.push(
    { id: 'pickup', pos: job.toPickup[job.toPickup.length - 1], kind: 'pickup', label: job.merchant },
    { id: 'drop', pos: route[route.length - 1], kind: 'drop', label: 'Customer' },
  );
  if (!active) {
    return {
      markers,
      routes: [{ id: 'preview', points: route, color: '#7C5CFF', weight: 5, dashed: true }],
      fit: { key: 'offer' + job.id, points: route },
    };
  }
  const p = pointAt(route, active.metres);
  markers.push({ id: 'courier', pos: p.pos, kind: 'courier', heading: p.heading, label: 'You' });
  const legEnd = active.phase === 'to_pickup' || active.phase === 'at_pickup' ? job.toPickup.length : route.length;
  return {
    markers,
    routes: [
      { id: 'all', points: route, color: '#3A3F5C', weight: 6 },
      {
        id: 'leg',
        points: remaining(route.slice(0, legEnd), active.metres),
        color: PHASE_COLOR[active.phase],
        weight: 6,
      },
    ],
    fit: { key: active.jobId + active.phase.replace('at_', 'to_').slice(0, 7), points: route },
    recenter,
    recenterTarget: 'courier',
  };
}
