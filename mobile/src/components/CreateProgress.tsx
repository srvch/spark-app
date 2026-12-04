import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { colors, space, themedStyles } from '../theme';

/**
 * A thin line under the New Spark header that fills as the required parts are done.
 * It stays pinned while the form scrolls, so the host always knows how close they are.
 */
export function CreateProgress({ done, total, label }: { done: number; total: number; label: string }) {
  const ratio = total === 0 ? 0 : Math.min(1, done / total);
  const width = useRef(new Animated.Value(ratio)).current;

  useEffect(() => {
    Animated.timing(width, { toValue: ratio, duration: 260, useNativeDriver: false }).start();
  }, [ratio, width]);

  return (
    <View style={styles.wrap} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: total, now: done }}>
      <View style={styles.row}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.count}>{done} of {total}</Text>
      </View>
      <View style={styles.track}>
        <Animated.View
          style={[
            styles.fill,
            {
              width: width.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
            },
          ]}
        />
      </View>
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  wrap: { paddingHorizontal: space.xl, paddingTop: space.xs, paddingBottom: space.sm },
  row: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: space.xs },
  label: { fontSize: 12, fontWeight: '700', color: colors.muted, letterSpacing: 0.2 },
  count: { fontSize: 12, fontWeight: '700', color: colors.primary },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.surface, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3, backgroundColor: colors.primary },
}));
