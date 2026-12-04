import { useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api, ApiError } from '../api';
import { InterestPicker } from '../components/InterestPicker';
import { ScreenHeader } from '../components/ScreenHeader';
import { useSession } from '../session';
import type { Category } from '../config';
import { colors, radius, space, themedStyles } from '../theme';

/**
 * Asks what the person is into. Shown once after sign-up (onDone moves on), and from the profile
 * (editing: true, where it saves and goes back).
 */
export function InterestsScreen({ onDone, editing = false }: { onDone: () => void; editing?: boolean }) {
  const insets = useSafeAreaInsets();
  const { me, refresh } = useSession();
  const [picked, setPicked] = useState<Category[]>((me?.interests ?? []) as Category[]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function toggle(c: Category) {
    setPicked((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]));
  }

  async function save(skip: boolean) {
    setBusy(true);
    setError('');
    try {
      await api('/me', { method: 'PATCH', body: skip ? { onboarded: true } : { interests: picked, onboarded: true } });
      await refresh();
      onDone();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not save. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.screen}>
      {editing && <ScreenHeader title={'Interests'} />}
      <ScrollView contentContainerStyle={[styles.body, { paddingTop: editing ? space.xl : insets.top + space.xl }]} showsVerticalScrollIndicator={false}>
        {!editing && <Text style={styles.title}>{'What are you into?'}</Text>}
        <Text style={styles.subtitle}>{'Sparks in these categories show first on the same day.'}</Text>
        <InterestPicker selected={picked} onToggle={toggle} />
        {error !== '' && <Text style={styles.error}>{error}</Text>}
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, space.lg) }]}>
        <Pressable onPress={() => void save(false)} disabled={busy} accessibilityRole="button" style={[styles.cta, busy && styles.ctaOff]}>
          {busy ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.ctaText}>{editing ? 'Save' : 'Continue'}</Text>}
        </Pressable>
        {!editing && (
          <Pressable onPress={() => void save(true)} disabled={busy} accessibilityRole="button" hitSlop={8}>
            <Text style={styles.skip}>{'Skip for now'}</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  body: { paddingHorizontal: space.lg, paddingTop: space.xl, paddingBottom: space.xl, gap: space.lg },
  title: { fontSize: 28, fontWeight: '800', color: colors.ink, letterSpacing: -0.6 },
  subtitle: { fontSize: 15, color: colors.muted, lineHeight: 21 },
  error: { color: colors.danger, fontSize: 13 },
  footer: { padding: space.lg, paddingBottom: 34, gap: space.md, backgroundColor: colors.surface, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  cta: { height: 52, borderRadius: radius.lg, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  ctaOff: { opacity: 0.6 },
  ctaText: { color: colors.onPrimary, fontSize: 16, fontWeight: '700' },
  skip: { textAlign: 'center', color: colors.muted, fontSize: 14, fontWeight: '700' },
}));
