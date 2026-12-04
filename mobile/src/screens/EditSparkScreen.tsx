import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, TextInput } from 'react-native';
import { api, ApiError } from '../api';
import { usePlan } from '../plan';
import { ScreenHeader } from '../components/ScreenHeader';
import type { RootProps } from '../navigation';
import { colors, radius, space, themedStyles } from '../theme';
import type { SparkDetail } from '../types';

/** Host edits a Spark's details. Time and length stay fixed so people who joined aren't surprised. */
export function EditSparkScreen({ route, navigation }: RootProps<'EditSpark'>) {
  const { limits } = usePlan();
  const { id } = route.params;
  const [loaded, setLoaded] = useState(false);
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [venue, setVenue] = useState('');
  const [address, setAddress] = useState('');
  const [capacity, setCapacity] = useState(5);
  const [joined, setJoined] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api<SparkDetail>(`/sparks/${id}`)
      .then((d) => {
        setTitle(d.title);
        setNote(d.description ?? '');
        setVenue(d.venueText ?? '');
        setAddress(d.address ?? '');
        setCapacity(d.capacity);
        setJoined(d.joinedCount);
        setLoaded(true);
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load this Spark'));
  }, [id]);

  const valid = title.trim().length >= 3 && venue.trim().length >= 2 && capacity >= Math.max(2, joined);

  async function save() {
    if (!valid || busy) return;
    setBusy(true);
    setError('');
    try {
      await api(`/sparks/${id}`, {
        method: 'PATCH',
        body: { title: title.trim(), description: note.trim(), venueText: venue.trim(), address: address.trim(), capacity },
      });
      navigation.goBack();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not save. Your changes are still here.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Edit Spark" />
      {!loaded ? (
        <View style={styles.center}>{error ? <Text style={styles.error}>{error}</Text> : <ActivityIndicator color={colors.primary} />}</View>
      ) : (
        <>
          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            <Field label="Name" value={title} onChange={setTitle} max={80} />
            <Field label="Note for people joining" value={note} onChange={setNote} max={500} multiline />
            <Field label="Exact venue" value={venue} onChange={setVenue} max={200} />
            <Field label="Address (optional)" value={address} onChange={setAddress} max={200} />
            <View style={styles.card}>
              <View style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Max people, including you</Text>
                  <Text style={styles.hint}>{joined} going now. You can't go below that.</Text>
                </View>
                <View style={styles.stepper}>
                  <Pressable onPress={() => setCapacity((c) => Math.max(Math.max(2, joined), c - 1))} accessibilityRole="button" accessibilityLabel="Fewer people" style={styles.stepBtn}>
                    <Text style={styles.stepText}>−</Text>
                  </Pressable>
                  <Text style={styles.stepValue}>{capacity}</Text>
                  <Pressable onPress={() => setCapacity((c) => Math.min(limits.capacity, c + 1))} accessibilityRole="button" accessibilityLabel="More people" style={styles.stepBtn}>
                    <Text style={styles.stepText}>+</Text>
                  </Pressable>
                </View>
              </View>
            </View>
            <Text style={styles.hint}>Start time and length can't be changed after a Spark is created.</Text>
            {error !== '' && <Text style={styles.error}>{error}</Text>}
          </ScrollView>
          <View style={styles.bar}>
            <Pressable onPress={save} disabled={!valid || busy} accessibilityRole="button" style={({ pressed }) => [styles.cta, (!valid || busy) && styles.ctaOff, pressed && styles.pressed]}>
              <Text style={styles.ctaText}>{busy ? 'Saving…' : 'Save changes'}</Text>
            </Pressable>
          </View>
        </>
      )}
    </View>
  );
}

function Field({ label, value, onChange, max, multiline }: { label: string; value: string; onChange: (v: string) => void; max: number; multiline?: boolean }) {
  return (
    <View style={styles.card}>
      <Text style={styles.label}>{label}</Text>
      <TextInput value={value} onChangeText={onChange} maxLength={max} multiline={multiline} style={[styles.input, multiline && styles.multi]} accessibilityLabel={label} />
      <Text style={styles.hint}>
        {value.length}/{max}
      </Text>
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  body: { padding: space.xl, gap: space.md, paddingBottom: 140 },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, gap: 6 },
  label: { fontSize: 12, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.4 },
  input: { fontSize: 16, color: colors.ink, paddingVertical: 6 },
  multi: { minHeight: 80, textAlignVertical: 'top' },
  hint: { fontSize: 13, color: colors.muted },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  stepBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.chip, alignItems: 'center', justifyContent: 'center' },
  stepText: { fontSize: 18, fontWeight: '600', color: colors.ink },
  stepValue: { fontSize: 17, fontWeight: '800', color: colors.ink, minWidth: 24, textAlign: 'center' },
  error: { color: colors.danger, fontSize: 14, paddingHorizontal: space.xl },
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: space.lg, paddingBottom: 34, backgroundColor: colors.surface, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  cta: { height: 54, borderRadius: radius.lg, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  ctaOff: { opacity: 0.4 },
  ctaText: { color: colors.onPrimary, fontSize: 17, fontWeight: '700' },
  pressed: { transform: [{ scale: 0.98 }] },
}));
