import { Text } from 'react-native';
import { ActionButton } from '../ActionButton';
import { styles } from './courierStyles';

/** Not on a job: go online to get requests (on this phone) or see the job board (synced). */
export function IdlePanel({ online, synced, onToggle }: { online: boolean; synced: boolean; onToggle: () => void }) {
  return (
    <>
      <Text style={styles.phase}>{online ? 'You are online' : 'You are offline'}</Text>
      <Text style={styles.addr}>
        {online
          ? 'Looking for nearby requests…'
          : synced
            ? 'Go online to see the live job board and claim deliveries.'
            : 'Go online to start receiving delivery requests.'}
      </Text>
      <ActionButton
        label={online ? 'Go offline' : 'Go online'}
        icon="power"
        tone={online ? 'neutral' : 'primary'}
        onPress={onToggle}
        style={{ marginTop: 16 }}
      />
    </>
  );
}
