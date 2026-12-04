import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { ApiError } from '../api';
import { useSession } from '../session';
import { SparkLogo } from '../components/SparkLogo';
import { colors, radius, space, type, themedStyles } from '../theme';

type Step = 'phone' | 'code' | 'name';

export function SignInScreen() {
  const { requestCode, verifyCode, continueAsGuest } = useSession();
  const [step, setStep] = useState<Step>('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const fullPhone = `+91${phone.replace(/\D/g, '')}`;

  async function run(action: () => Promise<void>) {
    setError('');
    setBusy(true);
    try {
      await action();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'name_required') {
        setStep('name'); // a new person: ask for a name, the code is still valid
      } else {
        setError(e instanceof ApiError ? e.message : 'Something went wrong');
      }
    } finally {
      setBusy(false);
    }
  }

  const submitPhone = () => run(async () => {
    await requestCode(fullPhone);
    setStep('code');
  });

  const submitCode = () => run(() => verifyCode(fullPhone, code.trim()));
  const submitName = () => run(() => verifyCode(fullPhone, code.trim(), name.trim()));
  const copy = {
    phone: { title: 'Welcome to Spark', sub: 'Small meetups near you. Sign in with your phone number.', cta: 'Send code', action: submitPhone, disabled: phone.replace(/\D/g, '').length < 10 },
    code: { title: 'Enter your code', sub: `We sent a 6-digit code to ${fullPhone}`, cta: 'Continue', action: submitCode, disabled: code.trim().length < 6 },
    name: { title: 'What should we call you?', sub: 'Your name is shown to the people you meet.', cta: 'Join Spark', action: submitName, disabled: name.trim().length < 2 },
  }[step];

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.hero}>
        <View style={styles.logoRow}>
          <SparkLogo size={60} wordmark />
        </View>
        <Text style={type.display}>{copy.title}</Text>
        <Text style={styles.sub}>{copy.sub}</Text>
      </View>

      <View style={styles.form}>
        {step === 'phone' && (
          <Field label={'Phone number'} prefix="+91">
            <TextInput
              style={styles.input}
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              placeholder="98765 43210"
              placeholderTextColor={colors.faint}
              autoFocus
              maxLength={12}
              accessibilityLabel="Phone number"
            />
          </Field>
        )}
        {step === 'code' && (
          <Field label="6-digit code">
            <TextInput
              style={[styles.input, styles.code]}
              value={code}
              onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 6))}
              keyboardType="number-pad"
              placeholder="······"
              placeholderTextColor={colors.faint}
              autoFocus
              accessibilityLabel="Six digit code"
            />
          </Field>
        )}
        {step === 'name' && (
          <Field label="Your name">
            <TextInput
              style={styles.input}
              value={name}
              onChangeText={setName}
              placeholder="First name"
              placeholderTextColor={colors.faint}
              autoFocus
              maxLength={40}
              accessibilityLabel="Your name"
            />
          </Field>
        )}

        {error !== '' && (
          <Text style={styles.error} accessibilityRole="alert">
            {error}
          </Text>
        )}
      </View>

      <Pressable
        onPress={copy.action}
        disabled={copy.disabled || busy}
        accessibilityRole="button"
        style={({ pressed }) => [styles.cta, (copy.disabled || busy) && styles.ctaOff, pressed && styles.pressed]}
      >
        <Text style={styles.ctaText}>{busy ? 'One moment…' : copy.cta}</Text>
      </Pressable>
      {step === 'phone' && (
        <Pressable onPress={() => run(continueAsGuest)} disabled={busy} accessibilityRole="button" hitSlop={8} style={styles.guest}>
          <Text style={styles.guestText}>Continue as guest</Text>
        </Pressable>
      )}
    </KeyboardAvoidingView>
  );
}

function Field({ label, prefix, children }: { label: string; prefix?: string; children: React.ReactNode }) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={styles.fieldRow}>
        {prefix && <Text style={styles.prefix}>{prefix}</Text>}
        {children}
      </View>
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: space.xl, paddingTop: 96, paddingBottom: 40, justifyContent: 'space-between' },
  hero: { gap: space.sm },
  logoRow: { marginBottom: space.md },
  logo: { width: 56, height: 56, borderRadius: 18, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginBottom: space.md },
  logoGlyph: { color: colors.onPrimary, fontSize: 26, fontWeight: '800' },
  sub: { ...type.body, color: colors.muted, marginTop: space.xs },
  form: { gap: space.md },
  field: { gap: space.xs },
  fieldLabel: { ...type.label, color: colors.muted, textTransform: 'uppercase' },
  fieldRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderRadius: radius.md, paddingHorizontal: space.lg, minHeight: 56 },
  prefix: { ...type.body, color: colors.muted, marginRight: space.sm, fontWeight: '600' },
  input: { flex: 1, ...type.body, fontSize: 18, color: colors.ink, minHeight: 56 },
  code: { letterSpacing: 8, fontWeight: '700' },
  error: { ...type.caption, color: colors.danger },
  cta: { height: 56, borderRadius: radius.lg, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  ctaOff: { opacity: 0.4 },
  guest: { alignItems: 'center', paddingVertical: space.md },
  guestText: { color: colors.primary, fontSize: 15, fontWeight: '700' },
  ctaText: { color: colors.onPrimary, fontSize: 17, fontWeight: '700' },
  pressed: { transform: [{ scale: 0.98 }] },
}));
