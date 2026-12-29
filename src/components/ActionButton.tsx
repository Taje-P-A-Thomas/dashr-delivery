import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radius, tone as tones, type Tone } from '../lib/theme';
import { PressScale } from './Motion';

type Props = {
  label: string;
  onPress: () => void;
  tone?: Tone;
  icon?: keyof typeof Ionicons.glyphMap;
  busy?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  compact?: boolean;
};

/**
 * The app's buttons. One colour per meaning: primary cyan for the next step, green to confirm,
 * red only to cancel or remove, slate for anything secondary. At least 48 points tall.
 */
export function ActionButton({
  label,
  onPress,
  tone = 'primary',
  icon,
  busy,
  disabled,
  accessibilityLabel,
  style,
  compact,
}: Props) {
  const t = tones[tone];
  const off = disabled || busy;
  return (
    <PressScale
      onPress={off ? undefined : onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      style={[
        styles.base,
        compact && styles.compact,
        { backgroundColor: t.bg },
        tone === 'neutral' && styles.outlined,
        off && styles.off,
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={t.text} />
      ) : (
        <>
          {icon ? <Ionicons name={icon} size={compact ? 16 : 20} color={t.text} /> : null}
          <Text style={[styles.label, compact && styles.labelCompact, { color: t.text }]}>{label}</Text>
        </>
      )}
    </PressScale>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 52,
    borderRadius: radius.sm + 1,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  compact: { minHeight: 44, paddingHorizontal: 14 },
  outlined: { borderWidth: 1, borderColor: colors.border },
  off: { opacity: 0.55 },
  label: { fontWeight: '900', fontSize: 16 },
  labelCompact: { fontSize: 14, fontWeight: '800' },
});
