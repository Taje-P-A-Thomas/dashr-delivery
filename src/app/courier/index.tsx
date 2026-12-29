import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActivePanel } from '../../components/courier/ActivePanel';
import { BoardPanel } from '../../components/courier/BoardPanel';
import { styles } from '../../components/courier/courierStyles';
import { IdlePanel } from '../../components/courier/IdlePanel';
import { OfferPanel } from '../../components/courier/OfferPanel';
import { LiveMap } from '../../components/LiveMap';
import { ModeBanner } from '../../components/ModeBanner';
import { courierMap } from '../../lib/courierMap';
import { type LatLng, routeLength } from '../../lib/geo';
import { CITY_CENTER, fullRoute, jobById } from '../../lib/places';
import { money } from '../../lib/pricing';
import { useSyncedRole } from '../../lib/session';
import { useDelivery } from '../../lib/store';
import { colors } from '../../lib/theme';
import { useRemoteCourier } from '../../lib/useRemoteCourier';
import { ActionButton } from '../../components/ActionButton';

/** Real GPS: where this phone actually is (shown as the blue dot). */
function useMyPosition() {
  const [me, setMe] = useState<LatLng | null>(null);
  const [gpsMsg, setGpsMsg] = useState('');
  useEffect(() => {
    let sub: Location.LocationSubscription | null = null;
    (async () => {
      try {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (!perm.granted) {
          setGpsMsg('Location is off · showing the demo city');
          return;
        }
        sub = await Location.watchPositionAsync({ accuracy: Location.Accuracy.Balanced, distanceInterval: 10 }, (l) =>
          setMe([l.coords.latitude, l.coords.longitude]),
        );
      } catch {
        setGpsMsg('GPS unavailable · showing the demo city');
      }
    })();
    return () => sub?.remove();
  }, []);
  return { me, gpsMsg };
}

/**
 * The courier screen. Signed in as a courier, jobs come from the server's job board and every step syncs;
 * otherwise the phone simulates requests on its own, as before.
 */
export default function Courier() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const synced = useSyncedRole() === 'courier';
  const local = useDelivery();
  const remote = useRemoteCourier(synced);
  const { me, gpsMsg } = useMyPosition();
  const [recenter, setRecenter] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [previewId, setPreviewId] = useState<string | null>(null);

  const online = synced ? remote.online : local.online;
  const offer = synced ? null : local.offer;
  const active = synced ? remote.active : local.active;
  const autoDrive = synced ? remote.autoDrive : local.autoDrive;
  const setAutoDrive = synced ? remote.setAutoDrive : local.setAutoDrive;
  const earnings = synced ? remote.earnings : local.earnings;
  const showBoard = synced && online && !active;

  const ticking = !!offer || showBoard;
  useEffect(() => {
    if (!ticking) return;
    const t = setInterval(() => setNow(Date.now()), offer ? 250 : 1000);
    return () => clearInterval(t);
  }, [ticking, offer]);

  const preview = showBoard ? (remote.open.find((o) => o.id === previewId) ?? remote.open[0]) : undefined;
  const job = active
    ? jobById(active.jobId)
    : offer
      ? jobById(offer.jobId)
      : preview
        ? jobById(preview.serviceId)
        : null;
  const mapState = courierMap({ job, active, me, recenter });
  const legLeft =
    active && job
      ? (active.phase.endsWith('pickup') ? routeLength(job.toPickup) : routeLength(fullRoute(job))) - active.metres
      : 0;
  const secondsLeft = offer ? Math.max(0, Math.ceil((offer.expiresAt - now) / 1000)) : 0;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <LiveMap state={mapState} center={CITY_CENTER} zoom={14} bottomPad={active || offer || showBoard ? 340 : 200} />

      <View style={[styles.topBar, { top: insets.top + 8 }]}>
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          style={styles.round}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <Ionicons name="chevron-back" size={24} color={colors.text} />
        </Pressable>
        <View style={styles.earn} accessibilityLabel={`Earned today ${money(earnings.today)}`}>
          <Text style={styles.earnLabel}>Today</Text>
          <Text style={styles.earnValue}>{money(earnings.today)}</Text>
          <Text style={styles.earnSub}>
            {earnings.trips} trips · {money(earnings.tips)} tips
          </Text>
        </View>
        <Pressable
          onPress={() => setRecenter(Date.now())}
          style={styles.round}
          accessibilityRole="button"
          accessibilityLabel="Recenter"
        >
          <Ionicons name="locate" size={22} color={colors.text} />
        </Pressable>
      </View>
      <View style={[styles.banner, { top: insets.top + 74 }]}>
        <ModeBanner role="courier" />
        {gpsMsg ? <Text style={[styles.gps, { position: 'relative', marginTop: 6 }]}>{gpsMsg}</Text> : null}
      </View>

      <View style={[styles.panel, { paddingBottom: insets.bottom + 16 }]}>
        {synced && remote.notice ? <Text style={styles.notice}>{remote.notice}</Text> : null}
        {active && job ? (
          <ActivePanel
            key={active.jobId + ('orderId' in active ? active.orderId : '')}
            job={job}
            phase={active.phase}
            legLeft={legLeft}
            autoDrive={autoDrive}
            setAutoDrive={setAutoDrive}
            onAdvance={synced ? remote.advance : local.advanceCourier}
            needsProof={synced}
            onRelease={synced ? remote.release : undefined}
            busy={synced && remote.busy}
            error={synced ? remote.error : ''}
          />
        ) : offer && job ? (
          <OfferPanel job={job} secondsLeft={secondsLeft} onAccept={local.acceptOffer} onDecline={local.declineOffer} />
        ) : showBoard ? (
          <>
            <BoardPanel
              open={remote.open}
              loading={remote.boardLoading}
              claiming={remote.claiming}
              onClaim={remote.claim}
              onPreview={setPreviewId}
              previewId={preview?.id ?? null}
              error={remote.error}
              now={now}
            />
            <ActionButton
              label="Go offline"
              icon="power"
              tone="neutral"
              compact
              onPress={() => remote.setOnline(false)}
              style={{ marginTop: 10 }}
            />
          </>
        ) : (
          <IdlePanel
            online={online}
            synced={synced}
            onToggle={() => (synced ? remote.setOnline(!online) : local.setOnline(!online))}
          />
        )}
      </View>
    </View>
  );
}
