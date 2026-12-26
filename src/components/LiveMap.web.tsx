import { createElement, useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { mapHtml } from './mapHtml';
import type { MapState } from './LiveMap';
import type { LatLng } from '../lib/geo';

export type { MapMarker, MapRoute, MapState } from './LiveMap';

/** Web: the same Leaflet page in a same-origin iframe. */
export function LiveMap({
  state,
  center,
  zoom = 14,
  bottomPad = 320,
}: {
  state: MapState;
  center: LatLng;
  zoom?: number;
  bottomPad?: number;
}) {
  const frame = useRef<HTMLIFrameElement | null>(null);
  const html = useMemo(() => mapHtml(center, zoom, bottomPad), []);
  const json = JSON.stringify(state);
  const latest = useRef(json);
  latest.current = json;

  const push = () => {
    const w = frame.current?.contentWindow as (Window & { __ready?: boolean; __apply?: (s: unknown) => void }) | null;
    if (w?.__ready && w.__apply) w.__apply(JSON.parse(latest.current));
  };

  useEffect(push, [json]);
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.data === 'parcelwise-map-ready') push();
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);

  return (
    <View style={StyleSheet.absoluteFill}>
      {createElement('iframe', {
        ref: frame,
        srcDoc: html,
        title: 'Live map',
        style: { border: 0, width: '100%', height: '100%', background: '#0E0F17' },
      })}
    </View>
  );
}
