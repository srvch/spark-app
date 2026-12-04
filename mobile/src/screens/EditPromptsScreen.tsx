import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { api, ApiError } from '../api';
import { ScreenHeader } from '../components/ScreenHeader';
import { colors, radius, space, themedStyles } from '../theme';

const OPTIONS = [
  { key: 'meet_spot', label: 'The best place to meet in my area is' },
  { key: 'good_at', label: 'Something I am good at' },
  { key: 'favourite_spark', label: 'The kind of Spark I love' },
  { key: 'always_bring', label: 'I always bring' },
] as const;

type Slot = { key: string | null; answer: string };

/** Up to three short answers on your profile, so people have something to talk about before they meet. */
export function EditPromptsScreen({ navigation }: { navigation: { goBack: () => void } }) {
  const [slots, setSlots] = useState<Slot[]>([
    { key: null, answer: '' },
    { key: null, answer: '' },
    { key: null, answer: '' },
  ]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void api<{ prompts: { key: string; answer: string }[] }>('/me').then((me) => {
      setSlots((prev) => prev.map((s, i) => (me.prompts?.[i] ? { key: me.prompts[i].key, answer: me.prompts[i].answer } : s)));
    });
  }, []);

  function update(i: number, patch: Partial<Slot>) {
    setSlots((prev) => prev.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  }

  async function save() {
    const prompts = slots.filter((s) => s.key && s.answer.trim()).map((s) => ({ key: s.key, answer: s.answer.trim() }));
    setBusy(true);
    try {
      await api('/me', { method: 'PATCH', body: { prompts } });
      navigation.goBack();
    } catch (e) {
      Alert.alert('Could not save', e instanceof ApiError ? e.message : 'Try again in a moment.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Profile prompts" />
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Text style={styles.hint}>Answer up to three. Keep each answer short.</Text>
        {slots.map((slot, i) => {
          const label = OPTIONS.find((o) => o.key === slot.key)?.label;
          return (
            <View key={i} style={styles.card}>
              <Text style={styles.label}>{label ?? `Prompt ${i + 1}`}</Text>
              <View style={styles.chips}>
                {OPTIONS.map((o) => {
                  const on = slot.key === o.key;
                  return (
                    <Pressable key={o.key} onPress={() => update(i, { key: on ? null : o.key })} accessibilityRole="button" accessibilityState={{ selected: on }} style={[styles.chip, on && styles.chipOn]}>
                      <Text style={[styles.chipText, on && styles.chipTextOn]}>{o.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
              {slot.key && (
                <TextInput
                  value={slot.answer}
                  onChangeText={(t) => update(i, { answer: t.slice(0, 140) })}
                  placeholder="Your answer"
                  placeholderTextColor={colors.faint}
                  style={styles.input}
                  accessibilityLabel={`Answer for prompt ${i + 1}`}
                />
              )}
            </View>
          );
        })}
        <Pressable onPress={() => void save()} disabled={busy} accessibilityRole="button" style={[styles.cta, busy && styles.ctaOff]}>
          <Text style={styles.ctaText}>{busy ? 'Saving…' : 'Save'}</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  body: { padding: space.lg, gap: space.md, paddingBottom: 40 },
  hint: { color: colors.muted, fontSize: 14 },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, gap: space.sm },
  label: { fontSize: 15, fontWeight: '700', color: colors.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: radius.pill, backgroundColor: colors.chip },
  chipOn: { backgroundColor: colors.primary },
  chipText: { fontSize: 12, fontWeight: '600', color: colors.muted },
  chipTextOn: { color: colors.onPrimary },
  input: { minHeight: 44, borderRadius: radius.md, backgroundColor: colors.bg, paddingHorizontal: space.md, paddingVertical: 10, fontSize: 16, color: colors.ink },
  cta: { height: 54, borderRadius: radius.lg, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginTop: space.sm },
  ctaOff: { opacity: 0.5 },
  ctaText: { color: colors.onPrimary, fontSize: 16, fontWeight: '700' },
}));
