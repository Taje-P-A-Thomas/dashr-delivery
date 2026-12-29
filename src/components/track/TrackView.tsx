import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fmtDistance, fmtMinutes, pointAt, remaining, routeLength } from '../../lib/geo';
import { STATUS_LABEL, etaMinutes } from '../../lib/orderUi';
import { fullRoute, itemCount, jobById } from '../../lib/places';
import { money } from '../../lib/pricing';
import { DEMO_FACTOR } from '../../lib/sim';
import { colors } from '../../lib/theme';
import type { TrackOrder } from '../../lib/trackOrder';
import { ActionButton } from '../ActionButton';
import { Avatar } from '../Avatar';
import { LiveMap, type MapState } from '../LiveMap';
import { InlineError } from '../StateViews';
import { styles } from './trackStyles';

const STEPS = [
  { key: 'placed', label: 'Order placed', icon: 'receipt-outline' },
  { key: 'pickup', label: 'Picked up', icon: 'bag-check-outline' },
  { key: 'way', label: 'On the way', icon: 'bicycle-outline' },
  { key: 'done', label: 'Delivered', icon: 'home-outline' },
] as const;

type Props = {
  order: TrackOrder;
  onBack: () => void;
  onRate: (stars: number) => void;
  /** On-device orders: the customer confirms they have it. */
  onConfirm?: () => void;
  /** Server orders: cancel until a courier takes it. */
  onCancel?: () => void;
  busy?: boolean;
  error?: string;
  banner?: ReactNode;
  /** The time to count down to auto-dispatch from (server orders only). */
  now?: number;
};

const stepFor = (s: TrackOrder['status']) =>
  s === 'delivered' ? 3 : s === 'on_the_way' || s === 'arrived' ? 2 : s === 'at_pickup' ? 1 : 0;

/** The tracking screen itself: live map, progress, courier card, items and the next action. */
export function TrackView({ order, onBack, onRate, onConfirm, onCancel, busy, error, banner, now = 0 }: Props) {
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState('');
  const [showItems, setShowItems] = useState(false);
  const job = jobById(order.jobId);
  const route = useMemo(() => fullRoute(job), [job]);
  const courier = order.courier;
  const pos = pointAt(route, order.metres);
  const total = routeLength(route);
  const pickupAt = routeLength(job.toPickup);
  const stepIndex = stepFor(order.status);
  const assigned = !!courier && order.status !== 'placed' && order.status !== 'cancelled';
  const left = Math.max(0, total - order.metres);
  const moving = assigned && order.status !== 'delivered';

  const map: MapState = {
    routes: [
      { id: 'all', points: route, color: '#3A3F5C', weight: 6 },
      ...(moving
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
      ...(assigned && courier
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
  const waitSeconds = order.autoAssignAt ? Math.max(0, Math.ceil((order.autoAssignAt - now) / 1000)) : 0;
  const headline =
    order.status === 'delivered'
      ? 'Enjoy! 🎉'
      : order.status === 'cancelled'
        ? 'Order cancelled'
        : order.status === 'arrived'
          ? 'At your door'
          : `Arriving in ${fmtMinutes(etaMinutes(order))}`;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <LiveMap state={map} center={route[0]} bottomPad={380} />

      <View style={[styles.topBar, { top: insets.top + 8 }]}>
        <Pressable onPress={onBack} style={styles.round} accessibilityRole="button" accessibilityLabel="Back">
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
          {banner}
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: 8 }}>
            <View style={{ flex: 1 }} accessibilityLiveRegion="polite">
              <Text style={order.status === 'cancelled' ? styles.cancelled : styles.status}>
                {STATUS_LABEL[order.status]}
              </Text>
              <Text style={styles.eta}>{headline}</Text>
            </View>
            {moving && order.status !== 'arrived' && (
              <View style={styles.distPill}>
                <Text style={styles.distText}>{fmtDistance(left)}</Text>
              </View>
            )}
          </View>

          <View style={styles.steps} accessibilityLabel={`Step ${stepIndex + 1} of 4: ${STEPS[stepIndex].label}`}>
            {STEPS.map((s, i) => {
              const done = i <= stepIndex && order.status !== 'cancelled';
              return (
                <View key={s.key} style={styles.step}>
                  <View style={[styles.stepDot, done && styles.stepDotOn]}>
                    <Ionicons name={s.icon} size={16} color={done ? '#fff' : colors.textMuted} />
                  </View>
                  {i < STEPS.length - 1 && (
                    <View style={[styles.stepLine, done && i < stepIndex && { backgroundColor: colors.accent2 }]} />
                  )}
                  <Text style={[styles.stepLabel, done && { color: colors.text }]}>{s.label}</Text>
                </View>
              );
            })}
          </View>

          {assigned && courier ? (
            <View style={styles.courier}>
              <Avatar name={courier.name} gradient={courier.gradient} size={50} />
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={styles.cName}>{courier.name}</Text>
                <Text style={styles.cSub}>
                  {courier.vehicle}
                  {courier.plate ? ` · ${courier.plate}` : ''}
                </Text>
                <Text style={styles.cRating}>★ {courier.rating}</Text>
              </View>
              <Pressable
                style={styles.action}
                onPress={() => say('Messaging is a mock-up in this concept')}
                accessibilityRole="button"
                accessibilityLabel="Message courier"
              >
                <Ionicons name="chatbubble" size={20} color={colors.text} />
              </Pressable>
              <Pressable
                style={[styles.action, { backgroundColor: colors.success }]}
                onPress={() => say('Calling is a mock-up in this concept')}
                accessibilityRole="button"
                accessibilityLabel="Call courier"
              >
                <Ionicons name="call" size={20} color="#06281D" />
              </Pressable>
            </View>
          ) : order.status !== 'cancelled' ? (
            <View style={[styles.courier, { justifyContent: 'center' }]}>
              <Text style={styles.cSub}>
                {order.remote && waitSeconds > 0
                  ? `On the job board for couriers · a demo courier takes it in ${waitSeconds}s`
                  : 'Matching you with the nearest courier…'}
              </Text>
            </View>
          ) : null}

          {order.proofNote && order.status === 'delivered' ? (
            <View style={styles.proof} accessibilityLabel={`Proof of delivery: ${order.proofNote}`}>
              <Ionicons name="shield-checkmark" size={18} color={colors.success} />
              <Text style={styles.proofText}>{order.proofNote}</Text>
            </View>
          ) : null}

          <Pressable
            onPress={() => setShowItems((v) => !v)}
            style={styles.items}
            accessibilityRole="button"
            accessibilityState={{ expanded: showItems }}
          >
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
                {order.note ? <Text style={styles.item}>Note for the courier: {order.note}</Text> : null}
                <Text style={styles.item}>
                  Delivery fee {money(order.fee)} · tip {money(order.tip)} · total {money(order.total)} (demo, no
                  payment taken)
                </Text>
              </View>
            )}
          </Pressable>

          <InlineError message={error ?? ''} />
          {order.status === 'arrived' && onConfirm && (
            <ActionButton
              label="I've got my order"
              tone="success"
              icon="checkmark"
              onPress={onConfirm}
              style={styles.cta}
            />
          )}
          {order.status === 'placed' && onCancel && (
            <ActionButton label="Cancel order" tone="danger" busy={busy} onPress={onCancel} style={styles.cta} />
          )}
          {order.status === 'delivered' && courier && (
            <View style={{ alignItems: 'center', marginTop: 8 }}>
              <Text style={styles.cSub}>How was {courier.name.split(' ')[0]}?</Text>
              <View style={{ flexDirection: 'row', gap: 4, marginTop: 4 }}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <Pressable
                    key={n}
                    onPress={() => onRate(n)}
                    accessibilityRole="button"
                    accessibilityLabel={`${n} star${n === 1 ? '' : 's'}`}
                    accessibilityState={{ selected: (order.rating ?? 0) >= n }}
                    style={{ padding: 5 }}
                  >
                    <Ionicons
                      name={(order.rating ?? 0) >= n ? 'star' : 'star-outline'}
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
        <View style={[styles.toast, { top: insets.top + 64 }]} accessibilityLiveRegion="polite">
          <Text style={{ color: colors.text }}>{toast}</Text>
        </View>
      ) : null}
    </View>
  );
}
