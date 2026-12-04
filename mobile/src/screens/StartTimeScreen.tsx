import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { StartPicker } from '../components/StartPicker';
import { usePlan } from '../plan';
import type { RootProps } from '../navigation';
import { colors, radius, space, themedStyles } from '../theme';
import { ScreenHeader } from '../components/ScreenHeader';

/** Its own page for choosing when a Spark starts, so the Create form stays short. Done hands the time back to Create. */
export function StartTimeScreen({ route, navigation }: RootProps<'StartTime'>) {
  const [value, setValue] = useState(() => new Date(route.params.value));
  const { limits } = usePlan();
  const windowLabel = limits.leadMs > 24 * 3_600_000 ? 'the next 7 days' : 'the next 24 hours';

  function done() {
    navigation.navigate({ name: 'Create', params: { startsAt: value.toISOString() }, merge: true });
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Start time" />
      <Text style={styles.hint}>{`Pick a time in ${windowLabel}.`}</Text>
      <StartPicker value={value} onChange={setValue} windowMs={limits.leadMs} />
      <Pressable onPress={done} accessibilityRole="button" style={({ pressed }) => [styles.cta, pressed && styles.pressed]}>
        <Text style={styles.ctaText}>Done</Text>
      </Pressable>
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surface, padding: space.xl, gap: space.lg, paddingBottom: 34 },
  hint: { fontSize: 14, color: colors.muted },
  cta: { marginTop: 'auto', height: 56, borderRadius: radius.lg, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  ctaText: { color: colors.onPrimary, fontSize: 17, fontWeight: '700' },
  pressed: { transform: [{ scale: 0.98 }] },
}));
