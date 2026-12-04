import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api, ApiError } from '../api';
import { useSession } from '../session';
import { ScreenHeader } from '../components/ScreenHeader';
import { colors, radius, space, themedStyles } from '../theme';

const DAYS = [
  { key: 'mon', label: 'Mon' },
  { key: 'tue', label: 'Tue' },
  { key: 'wed', label: 'Wed' },
  { key: 'thu', label: 'Thu' },
  { key: 'fri', label: 'Fri' },
  { key: 'sat', label: 'Sat' },
  { key: 'sun', label: 'Sun' },
];
const PARTS = [
  { key: 'morning', label: 'Morning' },
  { key: 'afternoon', label: 'Afternoon' },
  { key: 'evening', label: 'Evening' },
];

/** When you are usually free. Sparks at those times are suggested to you in Browse. Only you see this. */
export function FreeTimeScreen() {
  const { me, refresh } = useSession();
  const [slots, setSlots] = useState<string[]>(me?.freeSlots ?? []);
  const [saving, setSaving] = useState(false);

  if (!me) return null;

  const toggle = (slot: string) => setSlots((cur) => (cur.includes(slot) ? cur.filter((x) => x !== slot) : [...cur, slot]));

  async function save() {
    setSaving(true);
    try {
      await api('/me', { method: 'PATCH', body: { freeSlots: slots } });
      await refresh();
    } catch (e) {
      Alert.alert('Could not save', e instanceof ApiError ? e.message : 'Try again in a moment.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title="When you're free" />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.lead}>Tap the times you're usually free. We'll suggest Sparks that start then. Only you see this.</Text>
        <View style={styles.grid}>
          <View style={styles.row}>
            <View style={styles.dayCell} />
            {PARTS.map((p) => (
              <Text key={p.key} style={styles.head}>{p.label}</Text>
            ))}
          </View>
          {DAYS.map((d) => (
            <View key={d.key} style={styles.row}>
              <Text style={styles.dayCell}>{d.label}</Text>
              {PARTS.map((p) => {
                const slot = `${d.key}-${p.key}`;
                const on = slots.includes(slot);
                return (
                  <Pressable key={slot} onPress={() => toggle(slot)} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={`${d.label} ${p.label}`} style={[styles.cell, on && styles.cellOn]}>
                    <Text style={[styles.cellText, on && styles.cellTextOn]}>{on ? '✓' : ''}</Text>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
        <Pressable onPress={() => void save()} disabled={saving} accessibilityRole="button" style={[styles.save, saving && styles.disabled]}>
          {saving ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.saveText}>Save</Text>}
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, gap: space.lg, paddingBottom: space.xl },
  lead: { fontSize: 15, color: colors.muted, lineHeight: 21 },
  grid: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.md, gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  head: { flex: 1, fontSize: 11, fontWeight: '700', color: colors.muted, textAlign: 'center' },
  dayCell: { width: 44, fontSize: 14, fontWeight: '700', color: colors.ink },
  cell: { flex: 1, height: 40, borderRadius: radius.md, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  cellOn: { backgroundColor: colors.primary },
  cellText: { fontSize: 15, fontWeight: '800', color: colors.ink },
  cellTextOn: { color: colors.onPrimary },
  save: { height: 54, borderRadius: radius.lg, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  saveText: { fontSize: 16, fontWeight: '800', color: colors.onPrimary },
  disabled: { opacity: 0.5 },
}));
