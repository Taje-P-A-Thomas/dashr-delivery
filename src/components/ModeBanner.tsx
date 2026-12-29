import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Role } from '../lib/apiTypes';
import { OFFLINE_MESSAGE } from '../lib/api';
import { useSession } from '../lib/session';
import { colors } from '../lib/theme';

const ROLE_NAME: Record<Role, string> = { customer: 'customer', courier: 'courier', admin: 'dispatcher' };

/**
 * One line that says where this screen's data lives: synced with Parcelwise, or saved on this phone
 * (signed out, signed in with another role, or offline), with the next step one tap away.
 */
export function ModeBanner({ role }: { role: Role }) {
  const router = useRouter();
  const { server, user, recheck } = useSession();
  if (server === 'checking') return null;
  let dot: string = colors.textMuted;
  let text: string;
  let action: { label: string; onPress: () => void } | null = null;
  if (server === 'offline') {
    dot = colors.warning;
    text = OFFLINE_MESSAGE;
    action = { label: 'Retry', onPress: recheck };
  } else if (!user) {
    text = 'Saved on this phone';
    action = { label: 'Sign in to sync', onPress: () => router.push('/account') };
  } else if (user.role !== role) {
    text = `Signed in as a ${ROLE_NAME[user.role]} · this screen stays on the phone`;
    action = { label: 'Switch', onPress: () => router.push('/account') };
  } else {
    dot = colors.success;
    text = `Synced · ${user.name}${user.isDemo ? ' (shared demo)' : ''}`;
    action = { label: 'Account', onPress: () => router.push('/account') };
  }
  return (
    <View style={styles.wrap} accessibilityRole="summary">
      <View style={[styles.dot, { backgroundColor: dot }]} />
      <Text style={styles.text} numberOfLines={2}>
        {text}
      </Text>
      {action ? (
        <Pressable onPress={action.onPress} style={styles.action} accessibilityRole="button" hitSlop={6}>
          <Text style={styles.actionText}>{action.label}</Text>
          <Ionicons name="chevron-forward" size={14} color={colors.accent2} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(21,21,36,0.92)',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    paddingLeft: 12,
    minHeight: 44,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  text: { color: colors.textDim, fontSize: 13, flex: 1 },
  action: { flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingHorizontal: 12, gap: 2 },
  actionText: { color: colors.accent2, fontWeight: '700', fontSize: 13 },
});
