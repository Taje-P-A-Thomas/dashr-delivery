import { Pressable, ScrollView, Text, View } from 'react-native';
import type { OrderView } from '../../lib/apiTypes';
import { fmtDistance } from '../../lib/geo';
import { jobById } from '../../lib/places';
import { money } from '../../lib/pricing';
import { ActionButton } from '../ActionButton';
import { EmptyState, InlineError, Loading } from '../StateViews';
import { styles } from './courierStyles';

/** The server's job board: open orders any signed-in courier can claim. */
export function BoardPanel({
  open,
  loading,
  claiming,
  onClaim,
  onPreview,
  previewId,
  error,
  now,
}: {
  open: OrderView[];
  loading: boolean;
  claiming: string | null;
  onClaim: (id: string) => void;
  onPreview: (id: string) => void;
  previewId: string | null;
  error: string;
  now: number;
}) {
  if (loading) return <Loading label="Loading the job board" />;
  return (
    <View>
      <Text style={styles.phase}>Job board · {open.length} open</Text>
      <InlineError message={error} />
      {!open.length ? (
        <EmptyState
          icon="file-tray-outline"
          title="No open jobs right now"
          text="New orders appear here as customers place them."
        />
      ) : (
        <ScrollView style={{ maxHeight: 230, marginTop: 8 }}>
          {open.map((o) => {
            const job = jobById(o.serviceId);
            const wait = o.autoAssignAt ? Math.max(0, Math.ceil((o.autoAssignAt - now) / 1000)) : null;
            return (
              <View key={o.id} style={styles.jobRow}>
                <Pressable
                  style={{ flex: 1, minHeight: 44, justifyContent: 'center' }}
                  onPress={() => onPreview(o.id)}
                  accessibilityRole="button"
                  accessibilityLabel={`Show the ${job.merchant} job on the map`}
                >
                  <Text style={styles.jobTitle}>
                    {money(o.courierPayout)} · {job.merchant}
                  </Text>
                  <Text style={styles.small} numberOfLines={1}>
                    For {o.customerName} · {fmtDistance(o.distanceM)} drop-off{o.isSample ? ' · sample job' : ''}
                    {previewId === o.id ? ' · on the map' : ''}
                  </Text>
                  {wait !== null && wait > 0 ? (
                    <Text style={styles.pending}>A demo courier takes it in {wait}s</Text>
                  ) : null}
                </Pressable>
                <ActionButton
                  label="Claim"
                  compact
                  busy={claiming === o.id}
                  disabled={!!claiming}
                  onPress={() => onClaim(o.id)}
                  accessibilityLabel={`Claim ${job.merchant} job for ${money(o.courierPayout)}`}
                />
              </View>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}
