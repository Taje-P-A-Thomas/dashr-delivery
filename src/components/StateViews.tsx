import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { colors } from '../lib/theme';
import { ActionButton } from './ActionButton';

/** Loading, error and empty states, so every screen says what is going on. */
export function Loading({ label }: { label: string }) {
  return (
    <View style={styles.center} accessibilityLiveRegion="polite">
      <ActivityIndicator color={colors.accent2} accessibilityLabel={label} />
      <Text style={styles.dim}>{label}</Text>
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={styles.center} accessibilityRole="alert">
      <Ionicons name="cloud-offline-outline" size={30} color={colors.danger} />
      <Text style={styles.text}>{message}</Text>
      {onRetry ? <ActionButton label="Try again" tone="neutral" compact onPress={onRetry} /> : null}
    </View>
  );
}

export function EmptyState({
  icon,
  title,
  text,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  text: string;
}) {
  return (
    <View style={styles.center}>
      <Ionicons name={icon} size={30} color={colors.textMuted} />
      <Text style={styles.text}>{title}</Text>
      <Text style={styles.dim}>{text}</Text>
    </View>
  );
}

/** A one-line error under a form or panel. */
export function InlineError({ message }: { message: string }) {
  if (!message) return null;
  return (
    <Text style={styles.inline} accessibilityRole="alert" accessibilityLiveRegion="assertive">
      {message}
    </Text>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center', gap: 10, padding: 24 },
  text: { color: colors.text, fontSize: 15, fontWeight: '700', textAlign: 'center' },
  dim: { color: colors.textDim, fontSize: 13, textAlign: 'center', lineHeight: 18 },
  inline: { color: colors.danger, fontSize: 13, marginTop: 8, fontWeight: '600' },
});
