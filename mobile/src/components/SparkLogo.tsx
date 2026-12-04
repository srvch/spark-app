import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, themedStyles } from '../theme';

/**
 * The Spark mark: a rounded green tile with a white sparkle, optionally with the wordmark beside it.
 * Sized from one number so it scales cleanly for the sign-in page, the app icon preview and splash.
 */
export function SparkLogo({ size = 60, wordmark = false }: { size?: number; wordmark?: boolean }) {
  return (
    <View style={styles.row} accessibilityRole="image" accessibilityLabel="Spark">
      <View style={[styles.tile, { width: size, height: size, borderRadius: size * 0.3 }]}>
        <Ionicons name="sparkles" size={size * 0.5} color={colors.onPrimary} />
      </View>
      {wordmark && <Text style={[styles.word, { fontSize: size * 0.48 }]}>Spark</Text>}
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  tile: { backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  word: { color: colors.ink, fontWeight: '800', letterSpacing: -0.8 },
}));
