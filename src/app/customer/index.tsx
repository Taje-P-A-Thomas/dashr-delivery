import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fmtMinutes, routeLength } from '../../lib/geo';
import { listLabel } from '../../lib/format';
import { fullRoute, jobById, jobs } from '../../lib/places';
import { money, quote } from '../../lib/pricing';
import { DEMO_FACTOR } from '../../lib/sim';
import { colors } from '../../lib/theme';
import { STATUS_LABEL, etaMinutes } from '../../lib/orderUi';
import { useCustomerOrders } from '../../lib/useCustomerOrders';
import { ActionButton } from '../../components/ActionButton';
import { FadeIn, PressScale } from '../../components/Motion';
import { ModeBanner } from '../../components/ModeBanner';
import { InlineError, Loading } from '../../components/StateViews';

const KIND: Record<string, { icon: keyof typeof Ionicons.glyphMap; colors: [string, string]; label: string }> = {
  food: { icon: 'fast-food', colors: ['#F59E0B', '#F97316'], label: 'Food' },
  parcel: { icon: 'cube', colors: ['#7C5CFF', '#22D3EE'], label: 'Parcels' },
  grocery: { icon: 'basket', colors: ['#34D399', '#06B6D4'], label: 'Groceries' },
};

export default function CustomerHome() {
  const router = useRouter();
  const {
    synced,
    live: activeOrders,
    past,
    loading,
    error,
    place,
    placing,
    loadMore,
    loadingMore,
  } = useCustomerOrders();

  const order = (jobId: string) => {
    if (placing) return;
    place(jobId)
      .then((id) => router.push(`/customer/track/${id}`))
      .catch(() => {});
  };

  return (
    <SafeAreaView style={{ flex: 1 }} edges={['top']}>
      <ScrollView contentContainerStyle={styles.wrap}>
        <View style={styles.top}>
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
            style={styles.icon}
            accessibilityRole="button"
            accessibilityLabel="Back"
          >
            <Ionicons name="chevron-back" size={26} color={colors.text} />
          </Pressable>
          <View style={styles.loc}>
            <Ionicons name="location" size={14} color={colors.accent2} />
            <Text style={styles.locText}>New Kingston</Text>
          </View>
          <Pressable
            onPress={() => router.push('/account')}
            style={styles.icon}
            accessibilityRole="button"
            accessibilityLabel="Account"
          >
            <Ionicons name="person-circle-outline" size={26} color={colors.text} />
          </Pressable>
        </View>
        <View style={{ marginTop: 14 }}>
          <ModeBanner role="customer" />
        </View>
        <Text style={styles.h1}>What can we bring you?</Text>

        <View style={styles.cats}>
          {jobs.map((j, i) => {
            const k = KIND[j.kind];
            return (
              <FadeIn key={j.id} index={i} style={{ flex: 1 }}>
                <PressScale
                  onPress={() => order(j.id)}
                  style={styles.cat}
                  scaleTo={0.94}
                  accessibilityRole="button"
                  accessibilityLabel={`Order ${k.label.toLowerCase()} from ${j.merchant}, ${money(quote(j).total)}`}
                  accessibilityState={{ busy: placing === j.id }}
                >
                  <LinearGradient colors={k.colors} style={styles.catIcon} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
                    {placing === j.id ? (
                      <ActivityIndicator color="#fff" />
                    ) : (
                      <Ionicons name={k.icon} size={26} color="#fff" />
                    )}
                  </LinearGradient>
                  <Text style={styles.catLabel}>{k.label}</Text>
                  <Text style={styles.catPrice}>{money(quote(j).fee)}</Text>
                </PressScale>
              </FadeIn>
            );
          })}
        </View>

        <InlineError message={error} />
        {loading && <Loading label={synced ? 'Loading your orders' : 'Opening your saved orders'} />}
        {activeOrders.length > 0 && <Text style={styles.section}>Live now</Text>}
        {activeOrders.map((o) => {
          const j = jobById(o.jobId);
          const k = KIND[j.kind];
          const total = routeLength(fullRoute(j));
          const pct = Math.min(1, o.metres / total);
          return (
            <Pressable
              key={o.id}
              onPress={() => router.push(`/customer/track/${o.id}`)}
              style={styles.live}
              accessibilityRole="button"
              accessibilityLabel={`${j.merchant}: ${STATUS_LABEL[o.status]}. Open tracking`}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <LinearGradient colors={k.colors} style={styles.liveIcon}>
                  <Ionicons name={k.icon} size={20} color="#fff" />
                </LinearGradient>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={styles.liveTitle}>{j.merchant}</Text>
                  <Text style={styles.liveSub}>{STATUS_LABEL[o.status]}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.eta}>{o.status === 'arrived' ? 'Here' : fmtMinutes(etaMinutes(o))}</Text>
                  <Text style={styles.etaLabel}>ETA</Text>
                </View>
              </View>
              <View style={styles.bar}>
                <LinearGradient
                  colors={['#22D3EE', '#7C5CFF']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={[styles.barFill, { width: `${Math.max(4, pct * 100)}%` }]}
                />
              </View>
            </Pressable>
          );
        })}

        <Text style={styles.section}>Order again</Text>
        {jobs.map((j) => (
          <Pressable
            key={j.id}
            onPress={() => order(j.id)}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surface2 }]}
            accessibilityRole="button"
            accessibilityLabel={`Order ${j.title} from ${j.merchant}, ${money(quote(j).total)} with tip`}
          >
            <View style={[styles.rowIcon, { backgroundColor: KIND[j.kind].colors[0] + '26' }]}>
              <Ionicons name={KIND[j.kind].icon} size={20} color={KIND[j.kind].colors[0]} />
            </View>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={styles.rowTitle}>{j.title}</Text>
              <Text style={styles.rowSub} numberOfLines={1}>
                {j.merchant} · ~{fmtMinutes(quote(j).minutes)}
              </Text>
            </View>
            <Text style={styles.price}>{money(quote(j).fee)}</Text>
          </Pressable>
        ))}

        {past.length > 0 && <Text style={styles.section}>Past deliveries</Text>}
        {past.map((o) => {
          const j = jobById(o.jobId);
          const cancelled = o.status === 'cancelled';
          return (
            <Pressable
              key={o.id}
              style={styles.row}
              onPress={() => router.push(`/customer/track/${o.id}`)}
              accessibilityRole="button"
              accessibilityLabel={`${j.merchant}, ${cancelled ? 'cancelled' : 'delivered'} ${listLabel(o.deliveredAt || o.placedAt)}`}
            >
              <Ionicons
                name={cancelled ? 'close-circle' : 'checkmark-circle'}
                size={26}
                color={cancelled ? colors.textMuted : colors.success}
              />
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={styles.rowTitle}>{j.merchant}</Text>
                <Text style={styles.rowSub}>
                  {cancelled ? 'Cancelled · ' : ''}
                  {listLabel(o.deliveredAt || o.placedAt)} · {money(o.total)}
                </Text>
              </View>
              {o.rating ? <Text style={{ color: colors.warning }}>{'★'.repeat(o.rating)}</Text> : null}
            </Pressable>
          );
        })}
        {loadMore && (
          <ActionButton label="Show older orders" tone="neutral" compact busy={loadingMore} onPress={loadMore} />
        )}
        <Text style={styles.foot}>
          {synced
            ? `Your orders are saved to your account. If no courier claims one within 20 seconds, a demo courier takes it and moves ${DEMO_FACTOR}× faster than real time.`
            : `Simulated couriers move ${DEMO_FACTOR}× faster than real time so you can watch a full delivery in about a minute.`}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingBottom: 40, maxWidth: 640, width: '100%', alignSelf: 'center' },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  loc: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.surface,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
  },
  locText: { color: colors.text, fontWeight: '600', fontSize: 13 },
  h1: { color: colors.text, fontSize: 30, fontWeight: '900', marginTop: 18, letterSpacing: -0.5 },
  cats: { flexDirection: 'row', gap: 12, marginTop: 18 },
  cat: {
    backgroundColor: colors.surface,
    borderRadius: 13,
    paddingVertical: 18,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  catIcon: { width: 54, height: 54, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  catLabel: { color: colors.text, fontWeight: '700', marginTop: 10 },
  catPrice: { color: colors.textDim, fontSize: 12, marginTop: 2 },
  section: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginTop: 28,
    marginBottom: 10,
  },
  live: {
    backgroundColor: colors.surface,
    borderRadius: 13,
    padding: 16,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: 'rgba(34,211,238,0.35)',
  },
  liveIcon: { width: 42, height: 42, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  liveTitle: { color: colors.text, fontWeight: '800', fontSize: 16 },
  liveSub: { color: colors.accent2, fontSize: 13, marginTop: 2 },
  eta: { color: colors.text, fontWeight: '900', fontSize: 20 },
  etaLabel: { color: colors.textMuted, fontSize: 11 },
  bar: { height: 6, backgroundColor: colors.surface2, borderRadius: 3, marginTop: 14, overflow: 'hidden' },
  barFill: { height: 6, borderRadius: 3 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 11,
    padding: 14,
    marginBottom: 8,
  },
  rowIcon: { width: 40, height: 40, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { color: colors.text, fontWeight: '700', fontSize: 15 },
  rowSub: { color: colors.textDim, fontSize: 13, marginTop: 2 },
  price: { color: colors.text, fontWeight: '700' },
  foot: { color: colors.textMuted, fontSize: 12, textAlign: 'center', marginTop: 24, lineHeight: 18 },
});
