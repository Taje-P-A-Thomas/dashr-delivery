import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { Image as RNImage, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSession } from '../lib/session';
import { colors } from '../lib/theme';
import { FadeIn, PressScale } from '../components/Motion';

export default function Welcome() {
  const router = useRouter();
  const { user, server } = useSession();
  const account =
    server === 'offline'
      ? 'Offline · everything saves on this phone'
      : user
        ? `Signed in as ${user.name}${user.isDemo ? ' (demo)' : ''}`
        : 'Sign in or try a demo account';
  return (
    <LinearGradient colors={['#0F2A2E', colors.bg, colors.bg]} style={{ flex: 1 }}>
      <SafeAreaView style={styles.wrap}>
        <FadeIn style={{ alignItems: 'center' }}>
          <RNImage
            source={require('../../assets/logo.png')}
            style={styles.logo}
            accessibilityLabel="Parcelwise Courier logo"
          />
          <View
            accessible
            accessibilityRole="header"
            accessibilityLabel="Parcelwise Courier"
            style={{ alignItems: 'center' }}
          >
            <Text style={styles.brand}>Parcelwise</Text>
            <Text style={styles.sub}>COURIER</Text>
          </View>
          <Text style={styles.tag}>Live delivery tracking from Parcelwise Courier, for customers and couriers.</Text>
        </FadeIn>

        <FadeIn delay={150} style={{ gap: 14 }}>
          <Choice
            icon="bag-handle"
            colors={['#F59E0B', '#F97316']}
            title="I'm ordering"
            text="Order food, groceries or a parcel and watch it move on the map."
            onPress={() => router.push('/customer')}
          />
          <Choice
            icon="bicycle"
            colors={['#22D3EE', '#7C5CFF']}
            title="I'm delivering"
            text="Go online, accept jobs and navigate pickup to drop-off."
            onPress={() => router.push('/courier')}
          />
          {user?.role === 'admin' ? (
            <Choice
              icon="grid"
              colors={['#FBBF24', '#F97316']}
              title="I'm dispatching"
              text="Every live job, reassign couriers, cancel orders."
              onPress={() => router.push('/dispatch')}
            />
          ) : null}
          <Pressable
            onPress={() => router.push('/account')}
            style={styles.account}
            accessibilityRole="button"
            accessibilityLabel={`${account}. Open account`}
          >
            <Ionicons name="person-circle-outline" size={20} color={colors.accent2} />
            <Text style={styles.accountText}>{account}</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
          </Pressable>
        </FadeIn>
        <Text style={styles.note}>
          Concept app · Designed and Developed by Tajé Pierre André Thomas · Kingston, Jamaica sample data · demo runs
          8× faster
        </Text>
      </SafeAreaView>
    </LinearGradient>
  );
}

function Choice({
  icon,
  colors: c,
  title,
  text,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  colors: [string, string];
  title: string;
  text: string;
  onPress: () => void;
}) {
  return (
    <PressScale
      onPress={onPress}
      style={styles.card}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${text}`}
    >
      <LinearGradient colors={c} style={styles.cardIcon} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
        <Ionicons name={icon} size={28} color="#fff" />
      </LinearGradient>
      <View style={{ flex: 1, marginLeft: 16 }}>
        <Text style={styles.cardTitle}>{title}</Text>
        <Text style={styles.cardText}>{text}</Text>
      </View>
      <Ionicons name="chevron-forward" size={22} color={colors.textMuted} />
    </PressScale>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, padding: 24, justifyContent: 'space-around', maxWidth: 520, width: '100%', alignSelf: 'center' },
  logo: { width: 76, height: 76, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  brand: { color: colors.text, fontSize: 40, fontWeight: '900', marginTop: 14, letterSpacing: -1 },
  sub: { color: '#22D3EE', fontSize: 13, fontWeight: '800', letterSpacing: 4, marginTop: 2 },
  tag: { color: colors.textDim, fontSize: 15, marginTop: 6, textAlign: 'center' },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 18,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardIcon: { width: 56, height: 56, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { color: colors.text, fontSize: 18, fontWeight: '800' },
  cardText: { color: colors.textDim, fontSize: 13, marginTop: 4, lineHeight: 18 },
  note: { color: colors.textMuted, fontSize: 12, textAlign: 'center' },
  account: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
  },
  accountText: { color: colors.text, fontSize: 14, fontWeight: '600' },
});
