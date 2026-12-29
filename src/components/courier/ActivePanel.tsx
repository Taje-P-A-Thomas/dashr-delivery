import { useState } from 'react';
import { Pressable, Switch, Text, TextInput, View } from 'react-native';
import { fmtDistance, fmtMinutes } from '../../lib/geo';
import type { Job } from '../../lib/places';
import { SPEED } from '../../lib/sim';
import type { CourierPhase } from '../../lib/store';
import { colors, type Tone } from '../../lib/theme';
import { ActionButton } from '../ActionButton';
import { InlineError } from '../StateViews';
import { styles } from './courierStyles';

/** Phase colours follow the map: amber to the store, cyan to the customer, green to hand over. */
export const PHASE: Record<CourierPhase, { title: string; button: string; color: string; tone: Tone }> = {
  to_pickup: { title: 'Head to pickup', button: "I've arrived at the store", color: '#F59E0B', tone: 'primary' },
  at_pickup: { title: 'Collect the order', button: 'Order picked up', color: '#F59E0B', tone: 'primary' },
  to_drop: { title: 'Deliver to customer', button: "I've arrived", color: '#22D3EE', tone: 'primary' },
  at_drop: { title: 'Hand over the order', button: 'Complete delivery', color: '#34D399', tone: 'success' },
};

const PROOF_CHOICES = ['Handed to the customer', 'Left with reception', 'Left at the door'];

type Props = {
  job: Job;
  phase: CourierPhase;
  legLeft: number;
  autoDrive: boolean;
  setAutoDrive: (v: boolean) => void;
  onAdvance: (proofNote?: string) => void;
  /** Server jobs need a proof-of-delivery note to complete. */
  needsProof?: boolean;
  onRelease?: () => void;
  busy?: boolean;
  error?: string;
};

export function ActivePanel({
  job,
  phase,
  legLeft,
  autoDrive,
  setAutoDrive,
  onAdvance,
  needsProof,
  onRelease,
  busy,
  error,
}: Props) {
  const [proof, setProof] = useState('');
  const p = PHASE[phase];
  const proofReady = !needsProof || phase !== 'at_drop' || proof.trim().length >= 3;
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }} accessibilityLiveRegion="polite">
          <Text style={[styles.phase, { color: p.color }]}>{p.title}</Text>
          <Text style={styles.addr} numberOfLines={1}>
            {phase.endsWith('pickup') ? job.pickupName : job.dropName}
          </Text>
        </View>
        {legLeft > 1 && (
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={styles.big}>{fmtMinutes(legLeft / SPEED / 60)}</Text>
            <Text style={styles.small}>{fmtDistance(legLeft)}</Text>
          </View>
        )}
      </View>
      {phase === 'at_pickup' && (
        <View style={styles.list}>
          {job.items.map((it, i) => (
            <Text key={i} style={styles.small}>
              ☐ {it}
            </Text>
          ))}
        </View>
      )}
      {needsProof && phase === 'at_drop' && (
        <View>
          <TextInput
            value={proof}
            onChangeText={setProof}
            placeholder="Proof of delivery, e.g. handed to Ana"
            placeholderTextColor={colors.textMuted}
            maxLength={200}
            style={styles.input}
            accessibilityLabel="Proof of delivery note"
          />
          <View style={styles.chips}>
            {PROOF_CHOICES.map((c) => (
              <Pressable
                key={c}
                onPress={() => setProof(c)}
                style={[styles.chip, proof === c && styles.chipOn]}
                accessibilityRole="button"
                accessibilityState={{ selected: proof === c }}
              >
                <Text style={styles.chipText}>{c}</Text>
              </Pressable>
            ))}
          </View>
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
      <InlineError message={error ?? ''} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {onRelease && (phase === 'to_pickup' || phase === 'at_pickup') && (
          <ActionButton
            label="Hand back"
            tone="neutral"
            onPress={onRelease}
            disabled={busy}
            style={[styles.cta, { flex: 1 }]}
          />
        )}
        <ActionButton
          label={p.button}
          tone={p.tone}
          icon={phase === 'at_drop' ? 'checkmark' : 'arrow-forward'}
          busy={busy}
          disabled={!proofReady}
          onPress={() => onAdvance(needsProof && phase === 'at_drop' ? proof.trim() : undefined)}
          style={[styles.cta, { flex: 2 }]}
        />
      </View>
    </>
  );
}
