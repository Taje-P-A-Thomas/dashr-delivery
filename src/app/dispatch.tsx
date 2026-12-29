import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActionButton } from '../components/ActionButton';
import { JobCard } from '../components/dispatch/JobCard';
import { FadeIn } from '../components/Motion';
import { EmptyState, ErrorState, InlineError, Loading } from '../components/StateViews';
import { api, errorText } from '../lib/api';
import type { DispatchResponse } from '../lib/apiTypes';
import { useSession } from '../lib/session';
import { colors } from '../lib/theme';
import { usePoll } from '../lib/usePoll';

/** The dispatcher's board: every live job, who has it, and controls to reassign or cancel. */
export default function Dispatch() {
  const router = useRouter();
  const { token, user, server, handleError, recheck } = useSession();
  const isAdmin = server === 'online' && user?.role === 'admin';
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(() => api<DispatchResponse>('/api/dispatch', { token }), [token]);
  const poll = usePoll(isAdmin ? load : null, 4000, handleError);
  useEffect(() => {
    if (!isAdmin) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [isAdmin]);

  const act = async (id: string, body: Record<string, unknown>) => {
    setBusyId(id);
    setActionError('');
    try {
      await api('/api/dispatch', { method: 'POST', body: { id, ...body }, token });
      await poll.refresh();
    } catch (e) {
      setActionError(errorText(e));
      handleError(e);
    } finally {
      setBusyId(null);
    }
  };

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const data = poll.data;

  return (
    <SafeAreaView style={{ flex: 1 }} edges={['top']}>
      <ScrollView contentContainerStyle={styles.wrap}>
        <View style={styles.top}>
          <Pressable onPress={back} style={styles.icon} accessibilityRole="button" accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={26} color={colors.text} />
          </Pressable>
          <Pressable
            onPress={() => router.push('/account')}
            style={styles.icon}
            accessibilityRole="button"
            accessibilityLabel="Account"
          >
            <Ionicons name="person-circle-outline" size={26} color={colors.text} />
          </Pressable>
        </View>
        <Text style={styles.h1} accessibilityRole="header">
          Dispatch
        </Text>

        {server === 'checking' ? (
          <Loading label="Checking the server" />
        ) : server === 'offline' ? (
          <ErrorState message="Dispatch needs the server, and it can't be reached right now." onRetry={recheck} />
        ) : !isAdmin ? (
          <View style={{ gap: 12, marginTop: 12 }}>
            <EmptyState
              icon="grid-outline"
              title="For dispatchers"
              text="See every live job, move jobs between couriers, put them back on the board or cancel them."
            />
            <ActionButton label="Try the demo dispatcher" onPress={() => router.push('/account')} />
          </View>
        ) : poll.loading && !data ? (
          <Loading label="Loading live jobs" />
        ) : !data ? (
          <ErrorState message={poll.error || 'Could not load the board.'} onRetry={poll.refresh} />
        ) : (
          <>
            {data.sandboxed ? (
              <Text style={styles.note}>
                Demo dispatcher: you see and change demo orders only. Other visitors share this board.
              </Text>
            ) : null}
            <View style={styles.stats}>
              <Stat label="Waiting" value={data.counts.open} color={colors.warning} />
              <Stat label="Moving" value={data.counts.moving} color={colors.accent2} />
              <Stat label="Delivered today" value={data.counts.deliveredToday} color={colors.success} />
            </View>
            <InlineError message={actionError || poll.error} />
            <Text style={styles.section}>Live jobs</Text>
            {!data.jobs.length ? (
              <EmptyState
                icon="checkmark-done-outline"
                title="Nothing live right now"
                text="Place an order as the demo customer and it appears here within seconds."
              />
            ) : (
              data.jobs.map((j, i) => (
                <FadeIn key={j.id} index={i}>
                  <JobCard
                    job={j}
                    couriers={data.couriers}
                    busy={busyId === j.id}
                    now={now}
                    onReassign={(courierId) => act(j.id, { action: 'reassign', courierId })}
                    onCancel={() => act(j.id, { action: 'cancel' })}
                  />
                </FadeIn>
              ))
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Stat({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <View style={styles.stat} accessibilityLabel={`${label}: ${value}`}>
      <Text style={[styles.statValue, { color }]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingBottom: 40, maxWidth: 720, width: '100%', alignSelf: 'center' },
  top: { flexDirection: 'row', justifyContent: 'space-between' },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  h1: { color: colors.text, fontSize: 30, fontWeight: '900', marginTop: 8, letterSpacing: -0.5 },
  note: { color: colors.textDim, fontSize: 13, marginTop: 8, lineHeight: 18 },
  stats: { flexDirection: 'row', gap: 10, marginTop: 16 },
  stat: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  statValue: { fontSize: 24, fontWeight: '900' },
  statLabel: { color: colors.textDim, fontSize: 12, marginTop: 2 },
  section: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginTop: 22,
    marginBottom: 10,
  },
});
