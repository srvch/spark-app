import { Pressable, StyleSheet, View } from 'react-native';
import { colors, themedStyles } from '../theme';

/** The app's on/off control: a green track when on, a grey track when off. Used in Create and Filters. */
export function Toggle({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <Pressable
      onPress={() => onChange(!value)}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={label}
      hitSlop={6}
      style={[styles.track, value && styles.trackOn]}
    >
      <View style={[styles.knob, value && styles.knobOn]} />
    </Pressable>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  track: { width: 51, height: 31, borderRadius: 16, padding: 2, backgroundColor: colors.chip, justifyContent: 'center' },
  trackOn: { backgroundColor: colors.primary },
  knob: { width: 27, height: 27, borderRadius: 14, backgroundColor: '#FFFFFF', shadowColor: colors.dark, shadowOpacity: 0.15, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } },
  knobOn: { alignSelf: 'flex-end' },
}));
