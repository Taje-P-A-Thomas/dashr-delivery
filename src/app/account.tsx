import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActionButton } from '../components/ActionButton';
import { ErrorState, InlineError, Loading } from '../components/StateViews';
import { ApiError, errorText } from '../lib/api';
import type { Role, UserView } from '../lib/apiTypes';
import { useSession } from '../lib/session';
import { colors } from '../lib/theme';

const HOME: Record<Role, '/customer' | '/courier' | '/dispatch'> = {
  customer: '/customer',
  courier: '/courier',
  admin: '/dispatch',
};
const ROLE_LABEL: Record<Role, string> = { customer: 'Customer', courier: 'Courier', admin: 'Dispatcher' };

const DEMOS: { role: Role; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { role: 'customer', label: 'Try the demo customer', icon: 'bag-handle' },
  { role: 'courier', label: 'Try the demo courier', icon: 'bicycle' },
  { role: 'admin', label: 'Try the demo dispatcher', icon: 'grid' },
];

/** Sign in, create an account, or try a shared demo account in one tap. */
export default function Account() {
  const router = useRouter();
  const { user, server, signIn, signUp, demo, signOut, recheck } = useSession();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<'customer' | 'courier'>('customer');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});

  const run = async (key: string, fn: () => Promise<UserView>) => {
    setBusy(key);
    setError('');
    setFields({});
    try {
      const signedIn = await fn();
      router.replace(HOME[signedIn.role]);
    } catch (e) {
      setError(errorText(e));
      if (e instanceof ApiError) setFields(e.fields);
    } finally {
      setBusy(null);
    }
  };
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  return (
    <SafeAreaView style={{ flex: 1 }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
          <Pressable onPress={back} style={styles.back} accessibilityRole="button" accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={26} color={colors.text} />
          </Pressable>
          <Text style={styles.h1} accessibilityRole="header">
            {user ? 'Your account' : 'Sign in to sync'}
          </Text>
          <Text style={styles.sub}>
            Signed in, your orders, jobs and earnings are saved on Parcelwise's server and follow you to any phone or
            browser. Signed out, everything stays on this phone.
          </Text>

          {server === 'checking' ? (
            <Loading label="Checking the server" />
          ) : server === 'offline' ? (
            <ErrorState
              message="The server can't be reached right now. The app still works on this phone; try again in a moment."
              onRetry={recheck}
            />
          ) : user ? (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{user.name}</Text>
              <Text style={styles.dim}>
                {ROLE_LABEL[user.role]} · {user.isDemo ? 'shared demo account' : user.email}
              </Text>
              <ActionButton
                label={`Open the ${ROLE_LABEL[user.role].toLowerCase()} screen`}
                onPress={() => router.replace(HOME[user.role])}
                style={{ marginTop: 14 }}
              />
              <ActionButton
                label="Sign out"
                tone="neutral"
                onPress={() => signOut().catch(() => {})}
                style={{ marginTop: 10 }}
              />
            </View>
          ) : (
            <>
              <Text style={styles.section}>One tap, no sign-up</Text>
              {DEMOS.map((d) => (
                <ActionButton
                  key={d.role}
                  label={d.label}
                  icon={d.icon}
                  tone={d.role === 'customer' ? 'primary' : 'neutral'}
                  busy={busy === d.role}
                  disabled={!!busy}
                  onPress={() => run(d.role, () => demo(d.role))}
                  style={{ marginBottom: 10 }}
                />
              ))}
              <Text style={styles.dim}>Demo accounts are shared by everyone trying the app, and tidied regularly.</Text>

              <View style={styles.tabs} accessibilityRole="tablist">
                {(['signin', 'signup'] as const).map((m) => (
                  <Pressable
                    key={m}
                    onPress={() => setMode(m)}
                    style={[styles.tab, mode === m && styles.tabOn]}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: mode === m }}
                  >
                    <Text style={[styles.tabText, mode === m && { color: colors.text }]}>
                      {m === 'signin' ? 'Sign in' : 'Create account'}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {mode === 'signup' && (
                <>
                  <Field label="Your name" value={name} onChange={setName} error={fields.name} autoComplete="name" />
                  <Text style={styles.label}>I want to</Text>
                  <View style={styles.roles}>
                    {(['customer', 'courier'] as const).map((r) => (
                      <Pressable
                        key={r}
                        onPress={() => setRole(r)}
                        style={[styles.role, role === r && styles.roleOn]}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: role === r }}
                      >
                        <Ionicons name={r === 'customer' ? 'bag-handle' : 'bicycle'} size={18} color={colors.text} />
                        <Text style={styles.roleText}>
                          {r === 'customer' ? 'Order deliveries' : 'Deliver as a courier'}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  <InlineError message={fields.role ?? ''} />
                </>
              )}
              <Field
                label="Email"
                value={email}
                onChange={setEmail}
                error={fields.email}
                autoComplete="email"
                keyboardType="email-address"
              />
              <Field
                label="Password"
                value={password}
                onChange={setPassword}
                error={fields.password}
                secure
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                hint={mode === 'signup' ? 'At least 8 characters.' : undefined}
              />
              <InlineError message={Object.keys(fields).length ? '' : error} />
              <ActionButton
                label={mode === 'signin' ? 'Sign in' : 'Create account'}
                busy={busy === 'form'}
                disabled={!!busy}
                onPress={() =>
                  mode === 'signin'
                    ? run('form', () => signIn(email, password))
                    : run('form', () => signUp({ email, password, name, role }))
                }
                style={{ marginTop: 16 }}
              />
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Field({
  label,
  value,
  onChange,
  error,
  secure,
  hint,
  autoComplete,
  keyboardType,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  secure?: boolean;
  hint?: string;
  autoComplete?: 'email' | 'name' | 'current-password' | 'new-password';
  keyboardType?: 'email-address';
}) {
  return (
    <View style={{ marginTop: 12 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        secureTextEntry={secure}
        autoCapitalize={autoComplete === 'name' ? 'words' : 'none'}
        autoCorrect={false}
        autoComplete={autoComplete}
        keyboardType={keyboardType}
        accessibilityLabel={label}
        style={[styles.input, !!error && { borderColor: colors.danger }]}
        placeholderTextColor={colors.textMuted}
      />
      {hint && !error ? <Text style={styles.hint}>{hint}</Text> : null}
      <InlineError message={error ?? ''} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingBottom: 48, maxWidth: 520, width: '100%', alignSelf: 'center' },
  back: { width: 44, height: 44, justifyContent: 'center' },
  h1: { color: colors.text, fontSize: 30, fontWeight: '900', marginTop: 8, letterSpacing: -0.5 },
  sub: { color: colors.textDim, fontSize: 14, lineHeight: 20, marginTop: 6, marginBottom: 8 },
  section: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginTop: 18,
    marginBottom: 10,
  },
  dim: { color: colors.textDim, fontSize: 13, lineHeight: 18 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 18,
    borderWidth: 1,
    borderColor: colors.border,
    marginTop: 16,
  },
  cardTitle: { color: colors.text, fontSize: 20, fontWeight: '800' },
  tabs: { flexDirection: 'row', backgroundColor: colors.surface, borderRadius: 12, padding: 4, marginTop: 26 },
  tab: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 9 },
  tabOn: { backgroundColor: colors.surface2 },
  tabText: { color: colors.textDim, fontWeight: '700' },
  label: { color: colors.textDim, fontSize: 13, fontWeight: '700', marginTop: 4, marginBottom: 6 },
  hint: { color: colors.textMuted, fontSize: 12, marginTop: 4 },
  input: {
    minHeight: 48,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    color: colors.text,
    paddingHorizontal: 14,
    fontSize: 16,
  },
  roles: { flexDirection: 'row', gap: 10 },
  role: {
    flex: 1,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  roleOn: { borderColor: colors.accent2, backgroundColor: 'rgba(34,211,238,0.12)' },
  roleText: { color: colors.text, fontWeight: '700', fontSize: 13, flex: 1 },
});
