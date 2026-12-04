import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackButton } from './BackButton';
import { colors, space, themedStyles } from '../theme';

/** The top bar of every stack page: the shared back button on the left, the title in the middle, an optional action on the right. */
export function ScreenHeader({ title, right, onBack }: { title: string; right?: ReactNode; onBack?: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingTop: insets.top + space.sm }]}>
      <BackButton onPress={onBack} />
      <Text style={styles.title} numberOfLines={1}>
        {title}
      </Text>
      <View style={styles.side}>{right}</View>
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.xl, paddingBottom: space.sm, backgroundColor: colors.bg },
  title: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '700', color: colors.ink, marginHorizontal: space.sm },
  side: { minWidth: 42, alignItems: 'flex-end', justifyContent: 'center' },
}));
