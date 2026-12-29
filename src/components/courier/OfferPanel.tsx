import { Text, View } from 'react-native';
import { fmtDistance, fmtMinutes } from '../../lib/geo';
import type { Job } from '../../lib/places';
import { money, quote } from '../../lib/pricing';
import { colors } from '../../lib/theme';
import { ActionButton } from '../ActionButton';
import { styles } from './courierStyles';

/** A simulated job request on this phone, with a 20-second countdown. */
export function OfferPanel({
  job,
  secondsLeft,
  onAccept,
  onDecline,
}: {
  job: Job;
  secondsLeft: number;
  onAccept: () => void;
  onDecline: () => void;
}) {
  const q = quote(job);
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <Text style={styles.phase}>New request · {job.kind}</Text>
          <Text style={styles.big}>{money(q.courierPayout)}</Text>
          <Text style={styles.small}>
            Your share {money(q.courierPayout - q.tip)} + tip {money(q.tip)} · {fmtDistance(q.distanceM + q.pickupM)} ·
            ~{fmtMinutes(q.minutes - 3)}
          </Text>
        </View>
        <View style={styles.timer} accessibilityLabel={`${secondsLeft} seconds to accept`}>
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
        <ActionButton label="Decline" tone="neutral" onPress={onDecline} style={{ flex: 1 }} />
        <ActionButton label="Accept" icon="checkmark" onPress={onAccept} style={{ flex: 2 }} />
      </View>
    </>
  );
}
