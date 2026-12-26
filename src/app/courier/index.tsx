import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LiveMap, type MapMarker, type MapState } from '../../components/LiveMap';
import { type LatLng, fmtDistance, fmtMinutes, pointAt, remaining, routeLength } from '../../lib/geo';
import { CITY_CENTER } from '../../lib/places';
import { SPEED, fullRoute, jobById, useDelivery } from '../../lib/store';
import { colors } from '../../lib/theme';

const PHASE = {
  to_pickup: { title: 'Head to pickup', button: "I've arrived at the store", color: '#F59E0B' },
  at_pickup: { title: 'Collect the order', button: 'Order picked up', color: '#F59E0B' },
  to_drop: { title: 'Deliver to customer', button: "I've arrived", color: '#22D3EE' },
  at_drop: { title: 'Hand over the order', button: 'Complete delivery', color: '#34D399' },
} as const;

export default function Courier() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const {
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
  } = useDelivery();
  const [me, setMe] = useState<LatLng | null>(null);
  const [gpsMsg, setGpsMsg] = useState('');
  const [recenter, setRecenter] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!offer) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [offer]);

  // Real GPS: show where this phone actually is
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

  const job = active ? jobById(active.jobId) : offer ? jobById(offer.jobId) : null;
  const route = useMemo(() => (job ? fullRoute(job) : []), [job?.id]);

  const markers: MapMarker[] = [];
  if (me) markers.push({ id: 'me', pos: me, kind: 'user' });
  let mapState: MapState = {
    markers,
    fit: {
      key: 'city',
      points: [
        [18.0236, -76.7995],
        [18.0038, -76.744],
      ],
    },
  };

  if (job) {
    const pickup = job.toPickup[job.toPickup.length - 1];
    const drop = route[route.length - 1];
    markers.push(
      { id: 'pickup', pos: pickup, kind: 'pickup', label: job.merchant },
      { id: 'drop', pos: drop, kind: 'drop', label: 'Customer' },
    );
    if (active) {
      const p = pointAt(route, active.metres);
      markers.push({ id: 'courier', pos: p.pos, kind: 'courier', heading: p.heading, label: 'You' });
      const legEnd = active.phase === 'to_pickup' || active.phase === 'at_pickup' ? job.toPickup.length : route.length;
      mapState = {
        markers,
        routes: [
          { id: 'all', points: route, color: '#3A3F5C', weight: 6 },
          {
            id: 'leg',
            points: remaining(route.slice(0, legEnd), active.metres),
            color: PHASE[active.phase].color,
            weight: 6,
          },
        ],
        fit: { key: active.jobId + active.phase.replace('at_', 'to_').slice(0, 7), points: route },
        recenter,
        recenterTarget: 'courier',
      };
    } else {
      mapState = {
        markers,
        routes: [{ id: 'preview', points: route, color: '#7C5CFF', weight: 5, dashed: true }],
        fit: { key: 'offer' + job.id, points: route },
      };
    }
  } else if (recenter && me) {
    mapState = { ...mapState, recenter, recenterTarget: 'me' };
  }

  const legLeft =
    active && job
      ? (active.phase.endsWith('pickup') ? routeLength(job.toPickup) : routeLength(route)) - active.metres
      : 0;
  const secondsLeft = offer ? Math.max(0, Math.ceil((offer.expiresAt - now) / 1000)) : 0;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <LiveMap state={mapState} center={CITY_CENTER} zoom={14} bottomPad={active || offer ? 330 : 200} />

      <View style={[styles.topBar, { top: insets.top + 8 }]}>
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          style={styles.round}
          accessibilityLabel="Back"
        >
          <Ionicons name="chevron-back" size={24} color={colors.text} />
        </Pressable>
        <View style={styles.earn}>
          <Text style={styles.earnLabel}>Today</Text>
          <Text style={styles.earnValue}>J${earnings.today.toLocaleString()}</Text>
          <Text style={styles.earnSub}>
            {earnings.trips} trips · J${earnings.tips.toLocaleString()} tips
          </Text>
        </View>
        <Pressable onPress={() => setRecenter(Date.now())} style={styles.round} accessibilityLabel="Recenter">
          <Ionicons name="locate" size={22} color={colors.text} />
        </Pressable>
      </View>
      {gpsMsg ? <Text style={[styles.gps, { top: insets.top + 74 }]}>{gpsMsg}</Text> : null}

      <View style={[styles.panel, { paddingBottom: insets.bottom + 16 }]}>
        {active && job ? (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.phase, { color: PHASE[active.phase].color }]}>{PHASE[active.phase].title}</Text>
                <Text style={styles.addr} numberOfLines={1}>
                  {active.phase.endsWith('pickup') ? job.pickupName : job.dropName}
                </Text>
              </View>
              {legLeft > 1 && (
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.big}>{fmtMinutes(legLeft / SPEED / 60)}</Text>
                  <Text style={styles.small}>{fmtDistance(legLeft)}</Text>
                </View>
              )}
            </View>
            {active.phase === 'at_pickup' && (
              <View style={styles.list}>
                {job.items.map((it, i) => (
                  <Text key={i} style={styles.small}>
                    ☐ {it}
                  </Text>
                ))}
              </View>
            )}
            <View style={styles.autoRow}>
              <Text style={styles.small}>Auto-drive (demo)</Text>
              <Switch
                accessibilityLabel="Auto-drive the demo"
                value={autoDrive}
                onValueChange={setAutoDrive}
                trackColor={{ true: colors.accent, false: colors.surface2 }}
                thumbColor="#fff"
              />
            </View>
            <Pressable onPress={advanceCourier}>
              <LinearGradient
                colors={[PHASE[active.phase].color, '#7C5CFF']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.cta}
              >
                <Text style={styles.ctaText}>{PHASE[active.phase].button}</Text>
                <Ionicons name="arrow-forward" size={20} color="#fff" />
              </LinearGradient>
            </Pressable>
          </>
        ) : offer && job ? (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.phase}>New request · {job.kind}</Text>
                <Text style={styles.big}>J${(job.fee + job.tip).toLocaleString()}</Text>
                <Text style={styles.small}>
                  Fee J${job.fee} + tip J${job.tip} · {fmtDistance(routeLength(route))} · ~
                  {fmtMinutes(routeLength(route) / SPEED / 60)}
                </Text>
              </View>
              <View style={styles.timer}>
                <Text style={styles.timerText}>{secondsLeft}</Text>
              </View>
            </View>
            <View style={styles.legs}>
              <Text style={styles.leg}>
                <Text style={{ color: '#F59E0B' }}>●</Text> {job.pickupName}
              </Text>
              <Text style={styles.leg}>
                <Text style={{ color: colors.success }}>●</Text> {job.dropName}
              </Text>
            </View>
            <View style={styles.bar}>
              <View style={[styles.barFill, { width: `${(secondsLeft / 20) * 100}%` }]} />
            </View>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
              <Pressable onPress={declineOffer} style={[styles.btn, { flex: 1 }]}>
                <Text style={styles.btnText}>Decline</Text>
              </Pressable>
              <Pressable onPress={acceptOffer} style={{ flex: 2 }}>
                <LinearGradient
                  colors={['#34D399', '#06B6D4']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={[styles.btn, { backgroundColor: undefined }]}
                >
                  <Text style={[styles.btnText, { color: '#06281D' }]}>Accept</Text>
                </LinearGradient>
              </Pressable>
            </View>
          </>
        ) : (
          <>
            <Text style={styles.phase}>{online ? 'You are online' : 'You are offline'}</Text>
            <Text style={styles.addr}>
              {online ? 'Looking for nearby requests…' : 'Go online to start receiving delivery requests.'}
            </Text>
            <Pressable onPress={() => setOnline(!online)} style={{ marginTop: 16 }}>
              <LinearGradient
                colors={online ? ['#3A3F5C', '#2A2A44'] : ['#22D3EE', '#7C5CFF']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.cta}
              >
                <Ionicons name="power" size={20} color="#fff" />
                <Text style={styles.ctaText}>{online ? 'Go offline' : 'Go online'}</Text>
              </LinearGradient>
            </Pressable>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(21,21,36,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  earn: {
    alignItems: 'center',
    backgroundColor: 'rgba(21,21,36,0.92)',
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: colors.border,
  },
  earnLabel: { color: colors.textMuted, fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 1 },
  earnValue: { color: colors.text, fontSize: 20, fontWeight: '900' },
  earnSub: { color: colors.textDim, fontSize: 11 },
  gps: {
    position: 'absolute',
    alignSelf: 'center',
    color: colors.textDim,
    fontSize: 12,
    backgroundColor: 'rgba(21,21,36,0.92)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    overflow: 'hidden',
  },
  panel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.surface,
    borderTopLeftRadius: 17,
    borderTopRightRadius: 17,
    padding: 20,
    borderWidth: 1,
    borderColor: colors.border,
    elevation: 20,
  },
  phase: { color: colors.accent2, fontSize: 13, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.8 },
  addr: { color: colors.text, fontSize: 16, fontWeight: '600', marginTop: 4 },
  big: { color: colors.text, fontSize: 28, fontWeight: '900', letterSpacing: -0.5 },
  small: { color: colors.textDim, fontSize: 13, marginTop: 2 },
  list: { marginTop: 10, padding: 12, backgroundColor: colors.surface2, borderRadius: 8 },
  autoRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 },
  cta: {
    marginTop: 12,
    borderRadius: 11,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  ctaText: { color: '#fff', fontWeight: '900', fontSize: 16 },
  timer: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 3,
    borderColor: colors.accent2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timerText: { color: colors.text, fontWeight: '900', fontSize: 20 },
  legs: { marginTop: 12, gap: 6 },
  leg: { color: colors.text, fontSize: 14 },
  bar: { height: 4, backgroundColor: colors.surface2, borderRadius: 2, marginTop: 14, overflow: 'hidden' },
  barFill: { height: 4, backgroundColor: colors.accent2 },
  btn: { backgroundColor: colors.surface2, borderRadius: 10, paddingVertical: 15, alignItems: 'center' },
  btnText: { color: colors.text, fontWeight: '800', fontSize: 16 },
});
