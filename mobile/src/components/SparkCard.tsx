import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { CATEGORY_LABEL, type Category } from '../config';
import { CATEGORY_IMAGE } from '../categoryImages';
import { colors, radius, space, isDarkMode, themedStyles } from '../theme';
import type { SparkSummary } from '../types';

export function formatWhen(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return `Today ${time}`;
  return `${d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })} ${time}`;
}

export function distanceLabel(m: number): string {
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`;
}

/** One Spark in a list: the category art, when and where, and how full it is. */
export function SparkCard({ spark, onPress }: { spark: SparkSummary; onPress: () => void }) {
  const category = spark.category as Category;
  const left = Math.max(0, spark.capacity - spark.joinedCount);
  const fill = Math.min(1, spark.joinedCount / spark.capacity);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${spark.title}, ${formatWhen(spark.startsAt)}, ${left} spots left`}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.art}>
        {CATEGORY_IMAGE[category] && <Image source={CATEGORY_IMAGE[category]} style={styles.image} resizeMode="contain" />}
        <View style={styles.when}>
          <View style={styles.dot} />
          <Text style={styles.whenText}>{formatWhen(spark.startsAt)}</Text>
        </View>
      </View>
      <View style={styles.body}>
        <Text style={styles.title} numberOfLines={1}>
          {spark.title}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {CATEGORY_LABEL[category] ?? spark.category} · {spark.areaLabel}{typeof spark.distanceM === 'number' ? ` · ${distanceLabel(spark.distanceM)}` : ''}
        </Text>
        <View style={styles.row}>
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${fill * 100}%` }]} />
          </View>
          <Text style={styles.spots}>{left === 0 ? 'Full' : `${left} left`}</Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: 28, padding: space.sm, shadowColor: '#0E1714', shadowOpacity: 0.12, shadowRadius: 18, shadowOffset: { width: 0, height: 10 }, elevation: 3 },
  pressed: { transform: [{ scale: 0.985 }] },
  art: { height: 124, borderRadius: 20, backgroundColor: colors.primarySoft, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  image: { width: 88, height: 88 },
  when: { position: 'absolute', top: 12, left: 12, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: isDarkMode() ? 'rgba(14,23,20,0.92)' : 'rgba(255,255,255,0.92)', borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 5 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.primary },
  whenText: { fontSize: 12, fontWeight: '700', color: colors.ink },
  body: { padding: space.md, gap: 4 },
  title: { fontSize: 18, fontWeight: '700', color: colors.ink, letterSpacing: -0.3 },
  meta: { fontSize: 14, color: colors.muted },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.sm },
  track: { flex: 1, height: 5, borderRadius: 3, backgroundColor: colors.chip, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.primary, borderRadius: 3 },
  spots: { fontSize: 13, fontWeight: '700', color: colors.inkSoft },
}));
