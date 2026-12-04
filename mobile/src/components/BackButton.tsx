import { Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { colors, themedStyles } from '../theme';

/** The one back button in the app: a white round button with a chevron, as on the Spark page. */
export function BackButton({ style, onPress }: { style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  const navigation = useNavigation();
  return (
    <Pressable
      onPress={onPress ?? (() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Explore' as never)))}
      accessibilityRole="button"
      accessibilityLabel="Back"
      hitSlop={8}
      style={[styles.circle, style]}
    >
      <Ionicons name="chevron-back" size={20} color={colors.ink} />
    </Pressable>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  circle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.dark,
    shadowOpacity: 0.1,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
  },
}));
