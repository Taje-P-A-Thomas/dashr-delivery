import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ActivityIndicator } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '../../../components/Avatar';
import { LiveMap, type MapState } from '../../../components/LiveMap';
import { fmtDistance, fmtMinutes, remaining, routeLength } from '../../../lib/geo';
import { STATUS_LABEL, etaMinutes } from '../../../lib/orderUi';
import { couriers, itemCount } from '../../../lib/places';
import { DEMO_FACTOR, courierPosition, fullRoute, jobById, useDelivery } from '../../../lib/store';
import { colors } from '../../../lib/theme';

const STEPS = [
  { key: 'placed', label: 'Order placed', icon: 'receipt-outline' },
  { key: 'pickup', label: 'Picked up', icon: 'bag-check-outline' },
  { key: 'way', label: 'On the way', icon: 'bicycle-outline' },
  { key: 'done', label: 'Delivered', icon: 'home-outline' },
] as const;

export default function Track() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { orders, confirmDelivery, rate, loaded } = useDelivery();
  const [toast, setToast] = useState('');
  const [showItems, setShowItems] = useState(false);
  const order = orders.find((o) => o.id === id);

  const job = order ? jobById(order.jobId) : null;
  const route = useMemo(() => (job ? fullRoute(job) : []), [job?.id]);

  if (!loaded) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.accent} accessibilityLabel="Loading your order" />
      </View>
    );
  }
  if (!order || !job) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: colors.textDim }}>This order isn't active any more.</Text>
        <Pressable onPress={() => router.replace('/customer')}>
          <Text style={{ color: colors.accent2, marginTop: 12 }}>Back to orders</Text>
        </Pressable>
      </View>
    );
  }

  const courier = couriers[order.courier];
  const pos = courierPosition(order);
  const total = routeLength(route);
  const pickupAt = routeLength(job.toPickup);
  const stepIndex =
    order.status === 'delivered'
      ? 3
      : order.status === 'on_the_way' || order.status === 'arrived'
        ? 2
        : order.status === 'at_pickup'
          ? 1
          : 0;
  const assigned = order.status !== 'placed';
  const eta = etaMinutes(order);
  const left = total - order.metres;

  const map: MapState = {
    routes: [
      { id: 'all', points: route, color: '#3A3F5C', weight: 6 },
      ...(assigned && order.status !== 'delivered'
        ? [
            {
              id: 'ahead',
              points: remaining(route, order.metres),
              color: order.metres < pickupAt ? '#F59E0B' : '#22D3EE',
              weight: 6,
            },
          ]
        : []),
    ],
    markers: [
      { id: 'pickup', pos: job.toPickup[job.toPickup.length - 1], kind: 'pickup', label: job.merchant },
      { id: 'drop', pos: route[route.length - 1], kind: 'drop', label: 'You' },
      ...(assigned
        ? [
            {
              id: 'courier',
              pos: pos.pos,
              kind: 'courier' as const,
              heading: pos.heading,
              label: courier.name.split(' ')[0],
            },
          ]
        : []),
    ],
    fit: { key: order.id, points: route },
  };

  const say = (t: string) => {
    setToast(t);
    setTimeout(() => setToast(''), 2200);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <LiveMap state={map} center={route[0]} bottomPad={380} />

      <View style={[styles.topBar, { top: insets.top + 8 }]}>
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/customer'))}
          style={styles.round}
          accessibilityLabel="Back"
        >
          <Ionicons name="chevron-back" size={24} color={colors.text} />
        </Pressable>
        <View style={styles.demo}>
          <Ionicons name="flash" size={12} color={colors.warning} />
          <Text style={styles.demoText}>Demo {DEMO_FACTOR}× speed</Text>
        </View>
      </View>

      <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
        <View style={styles.grab} />
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              <Text style={styles.status}>{STATUS_LABEL[order.status]}</Text>
              <Text style={styles.eta}>
                {order.status === 'delivered'
                  ? 'Enjoy! 🎉'
                  : order.status === 'arrived'
                    ? 'At your door'
                    : `Arriving in ${fmtMinutes(eta)}`}
              </Text>
            </View>
            {order.status !== 'delivered' && order.status !== 'arrived' && (
              <View style={styles.distPill}>
                <Text style={styles.distText}>{fmtDistance(left)}</Text>
              </View>
            )}
          </View>

          <View style={styles.steps}>
            {STEPS.map((s, i) => {
              const done = i <= stepIndex;
              return (
                <View key={s.key} style={styles.step}>
                  <View style={[styles.stepDot, done && styles.stepDotOn]}>
                    <Ionicons name={s.icon} size={16} color={done ? '#fff' : colors.textMuted} />
                  </View>
                  {i < STEPS.length - 1 && (
                    <View style={[styles.stepLine, i < stepIndex && { backgroundColor: colors.accent2 }]} />
                  )}
                  <Text style={[styles.stepLabel, done && { color: colors.text }]}>{s.label}</Text>
                </View>
              );
            })}
          </View>

          {assigned ? (
            <View style={styles.courier}>
              <Avatar name={courier.name} gradient={courier.gradient} size={50} />
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={styles.cName}>{courier.name}</Text>
                <Text style={styles.cSub}>
                  {courier.vehicle} · {courier.plate}
                </Text>
                <Text style={styles.cRating}>★ {courier.rating}</Text>
              </View>
              <Pressable
                style={styles.action}
                onPress={() => say('Messaging is a mock-up in this concept')}
                accessibilityLabel="Message courier"
              >
                <Ionicons name="chatbubble" size={20} color={colors.text} />
              </Pressable>
              <Pressable
                style={[styles.action, { backgroundColor: colors.success }]}
                onPress={() => say('Calling is a mock-up in this concept')}
                accessibilityLabel="Call courier"
              >
                <Ionicons name="call" size={20} color="#06281D" />
              </Pressable>
            </View>
          ) : (
            <View style={[styles.courier, { justifyContent: 'center' }]}>
              <Text style={styles.cSub}>Matching you with the nearest courier…</Text>
            </View>
          )}

          <Pressable onPress={() => setShowItems((v) => !v)} style={styles.items}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={styles.itemsTitle}>
                {job.merchant} · {itemCount(job.items)} {itemCount(job.items) === 1 ? 'item' : 'items'}
              </Text>
              <Ionicons name={showItems ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textDim} />
            </View>
            {showItems && (
              <View style={{ marginTop: 8 }}>
                {job.items.map((it, i) => (
                  <Text key={i} style={styles.item}>
                    • {it}
                  </Text>
                ))}
                <Text style={[styles.item, { marginTop: 6 }]}>Deliver to: {job.dropName}</Text>
                <Text style={styles.item}>
                  Delivery fee J${job.fee.toLocaleString()} · tip J${job.tip.toLocaleString()} (demo, no payment taken)
                </Text>
              </View>
            )}
          </Pressable>

          {order.status === 'arrived' && (
            <Pressable onPress={() => confirmDelivery(order.id)}>
              <LinearGradient
                colors={['#34D399', '#06B6D4']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.cta}
              >
                <Text style={styles.ctaText}>I've got my order</Text>
              </LinearGradient>
            </Pressable>
          )}
          {order.status === 'delivered' && (
            <View style={{ alignItems: 'center', marginTop: 8 }}>
              <Text style={styles.cSub}>How was {courier.name.split(' ')[0]}?</Text>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <Pressable key={n} onPress={() => rate(order.id, n)} accessibilityLabel={`${n} stars`}>
                    <Ionicons
                      name={(order.rating || 0) >= n ? 'star' : 'star-outline'}
                      size={34}
                      color={colors.warning}
                    />
                  </Pressable>
                ))}
              </View>
            </View>
          )}
        </ScrollView>
      </View>

      {toast ? (
        <View style={[styles.toast, { top: insets.top + 64 }]}>
          <Text style={{ color: colors.text }}>{toast}</Text>
        </View>
      ) : null}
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
  demo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(21,21,36,0.92)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  demoText: { color: colors.textDim, fontSize: 12, fontWeight: '600' },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: '58%',
    backgroundColor: colors.surface,
    borderTopLeftRadius: 17,
    borderTopRightRadius: 17,
    paddingHorizontal: 20,
    paddingTop: 10,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 20,
    elevation: 20,
  },
  grab: {
    width: 40,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.border,
    alignSelf: 'center',
    marginBottom: 12,
  },
  status: { color: colors.accent2, fontSize: 13, fontWeight: '700' },
  eta: { color: colors.text, fontSize: 26, fontWeight: '900', marginTop: 2, letterSpacing: -0.5 },
  distPill: { backgroundColor: colors.surface2, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 7 },
  distText: { color: colors.textDim, fontWeight: '700' },
  steps: { flexDirection: 'row', marginTop: 18, marginBottom: 6 },
  step: { flex: 1, alignItems: 'center' },
  stepDot: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  stepDotOn: { backgroundColor: colors.accent },
  stepLine: { position: 'absolute', top: 16, left: '50%', width: '100%', height: 3, backgroundColor: colors.surface2 },
  stepLabel: { color: colors.textMuted, fontSize: 11, marginTop: 6, fontWeight: '600', textAlign: 'center' },
  courier: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface2,
    borderRadius: 12,
    padding: 12,
    marginTop: 14,
    minHeight: 74,
  },
  cName: { color: colors.text, fontWeight: '800', fontSize: 16 },
  cSub: { color: colors.textDim, fontSize: 13, marginTop: 2 },
  cRating: { color: colors.warning, fontSize: 12, marginTop: 2, fontWeight: '700' },
  action: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
  items: { marginTop: 12, padding: 14, borderRadius: 11, borderWidth: 1, borderColor: colors.border },
  itemsTitle: { color: colors.text, fontWeight: '700', flex: 1 },
  item: { color: colors.textDim, fontSize: 13, marginTop: 3 },
  cta: { marginTop: 14, borderRadius: 11, paddingVertical: 16, alignItems: 'center' },
  ctaText: { color: '#06281D', fontWeight: '900', fontSize: 16 },
  toast: {
    position: 'absolute',
    alignSelf: 'center',
    backgroundColor: colors.surface2,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
});
