import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { DispatchCourier, OrderView } from '../../lib/apiTypes';
import { listLabel } from '../../lib/format';
import { jobById } from '../../lib/places';
import { money } from '../../lib/pricing';
import type { ServerStatus } from '../../lib/progress';
import { colors, tone, type Tone } from '../../lib/theme';
import { ActionButton } from '../ActionButton';
import { Avatar } from '../Avatar';

/** Amber while it waits for a courier, cyan while it moves. */
const STATUS: Partial<Record<ServerStatus, { label: string; tone: Tone }>> = {
  placed: { label: 'Waiting for a courier', tone: 'pending' },
  claimed: { label: 'Heading to the store', tone: 'primary' },
  picked_up: { label: 'Picked up', tone: 'primary' },
  on_the_way: { label: 'On the way', tone: 'primary' },
};

type Props = {
  job: OrderView;
  couriers: DispatchCourier[];
  busy: boolean;
  now: number;
  onReassign: (courierId: string | null) => void;
  onCancel: () => void;
};

/** One live job on the dispatch board, with reassign and cancel. */
export function JobCard({ job, couriers, busy, now, onReassign, onCancel }: Props) {
  const [picking, setPicking] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const service = jobById(job.serviceId);
  const s = STATUS[job.status] ?? { label: job.status, tone: 'neutral' as Tone };
  const wait = job.autoAssignAt ? Math.max(0, Math.ceil((job.autoAssignAt - now) / 1000)) : null;
  const canBoard = job.status === 'placed' || job.status === 'claimed';
  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{service.merchant}</Text>
          <Text style={styles.dim}>
            {job.customerName} · {money(job.total)} · placed {listLabel(job.placedAt)}
            {job.isSample ? ' · sample' : ''}
          </Text>
        </View>
        <View style={[styles.chip, { backgroundColor: tone[s.tone].bg }]}>
          <Text style={[styles.chipText, { color: tone[s.tone].text }]}>{s.label}</Text>
        </View>
      </View>
      <View style={[styles.row, { marginTop: 10 }]}>
        {job.courier ? (
          <>
            <Avatar name={job.courier.name} gradient={job.courier.gradient} size={32} />
            <Text style={styles.courier}>
              {job.courier.name} · {job.mode === 'bot' ? 'demo courier' : 'live'}
            </Text>
          </>
        ) : (
          <Text style={styles.pending}>
            On the board{wait !== null ? (wait > 0 ? ` · demo courier in ${wait}s` : ' · going to a demo courier') : ''}
          </Text>
        )}
      </View>
      {picking ? (
        <View style={styles.picker} accessibilityRole="menu">
          {couriers.map((c) => (
            <Pressable
              key={c.id}
              style={styles.option}
              onPress={() => {
                setPicking(false);
                onReassign(c.id);
              }}
              disabled={c.id === job.courier?.id}
              accessibilityRole="menuitem"
              accessibilityState={{ disabled: c.id === job.courier?.id }}
            >
              <Avatar name={c.name} gradient={c.gradient} size={28} />
              <Text style={[styles.optionText, c.id === job.courier?.id && { color: colors.textMuted }]}>
                {c.name} · {c.activeJobs ? `${c.activeJobs} on the go` : 'free'}
                {c.isDemo ? ' · demo' : ''}
              </Text>
            </Pressable>
          ))}
          {canBoard && job.courier ? (
            <Pressable
              style={styles.option}
              onPress={() => {
                setPicking(false);
                onReassign(null);
              }}
              accessibilityRole="menuitem"
            >
              <Ionicons name="return-up-back" size={22} color={colors.accent2} />
              <Text style={styles.optionText}>Back to the job board</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <View style={[styles.row, { gap: 10, marginTop: 12 }]}>
        <ActionButton
          label={picking ? 'Close' : job.courier ? 'Reassign' : 'Assign'}
          tone="neutral"
          compact
          busy={busy}
          onPress={() => setPicking((v) => !v)}
          style={{ flex: 1 }}
        />
        <ActionButton
          label={confirmCancel ? 'Tap again to cancel' : 'Cancel job'}
          tone="danger"
          compact
          disabled={busy}
          onPress={() => (confirmCancel ? onCancel() : setConfirmCancel(true))}
          style={{ flex: 1 }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: 13,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  row: { flexDirection: 'row', alignItems: 'center' },
  title: { color: colors.text, fontWeight: '800', fontSize: 16 },
  dim: { color: colors.textDim, fontSize: 13, marginTop: 2 },
  chip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12, marginLeft: 8 },
  chipText: { fontSize: 12, fontWeight: '800' },
  courier: { color: colors.text, fontSize: 14, marginLeft: 8, fontWeight: '600' },
  pending: { color: colors.warning, fontSize: 13, fontWeight: '700' },
  picker: { marginTop: 10, borderRadius: 10, backgroundColor: colors.surface2, paddingVertical: 4 },
  option: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12 },
  optionText: { color: colors.text, fontSize: 14, flex: 1 },
});
