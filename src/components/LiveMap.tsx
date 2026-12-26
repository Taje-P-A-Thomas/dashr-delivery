import { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView as RNWebView } from 'react-native-webview';
import type { ComponentType } from 'react';

// react-native-webview's class types lag behind React 19's; this keeps strict mode happy.
type WebViewHandle = { injectJavaScript: (js: string) => void };
const WebView = RNWebView as unknown as ComponentType<Record<string, unknown> & { ref?: React.Ref<WebViewHandle> }>;
import type { LatLng } from '../lib/geo';
import { mapHtml } from './mapHtml';

export type MapRoute = {
  id: string;
  points: LatLng[];
  color: string;
  weight?: number;
  opacity?: number;
  dashed?: boolean;
};
export type MapMarker = {
  id: string;
  pos: LatLng;
  kind: 'courier' | 'pickup' | 'drop' | 'user';
  heading?: number;
  label?: string;
};
export type MapState = {
  routes?: MapRoute[];
  markers?: MapMarker[];
  fit?: { key: string; points: LatLng[] };
  follow?: string;
  recenter?: number;
  recenterTarget?: string;
};

type Props = { state: MapState; center: LatLng; zoom?: number; bottomPad?: number };

/** Native: WebView running Leaflet (no Google Maps key needed, works in Expo Go and APKs). */
export function LiveMap({ state, center, zoom = 14, bottomPad = 320 }: Props) {
  const ref = useRef<WebViewHandle>(null);
  const ready = useRef(false);
  const html = useMemo(() => mapHtml(center, zoom, bottomPad), []);
  const json = JSON.stringify(state);

  useEffect(() => {
    if (ready.current) ref.current?.injectJavaScript(`window.__apply(${json});true;`);
  }, [json]);

  return (
    <View style={StyleSheet.absoluteFill}>
      <WebView
        ref={ref}
        originWhitelist={['*']}
        source={{ html, baseUrl: 'https://parcelwise-courier.vercel.app/' }}
        style={{ flex: 1, backgroundColor: '#0E0F17' }}
        onMessage={(e: { nativeEvent: { data: string } }) => {
          if (e.nativeEvent.data === 'ready') {
            ready.current = true;
            ref.current?.injectJavaScript(`window.__apply(${json});true;`);
          }
        }}
        javaScriptEnabled
        scrollEnabled={false}
        overScrollMode="never"
        setSupportMultipleWindows={false}
      />
    </View>
  );
}
