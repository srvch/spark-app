import { forwardRef, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Animated, StyleSheet, TextInput, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';
import { colors, themedStyles } from '../theme';

const REST = 'rgba(14,140,106,0)';
const AnimatedTextInput = Animated.createAnimatedComponent(TextInput);

/**
 * Tracks whether a field has focus and animates a green border to match.
 * Use the returned handlers on a TextInput, and the borderColor on the box around it.
 */
export function useFocusRing() {
  const [focused, setFocused] = useState(false);
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(anim, { toValue: focused ? 1 : 0, duration: 180, useNativeDriver: false }).start();
  }, [focused]);
  const borderColor = anim.interpolate({ inputRange: [0, 1], outputRange: [REST, colors.primary] });
  return { focused, setFocused, borderColor };
}

/** A box whose border turns green while its input is focused. Forwards its ref, like a View. */
export const FocusBox = forwardRef<ComponentRef<typeof Animated.View>, { borderColor: Animated.AnimatedInterpolation<string>; style?: StyleProp<ViewStyle>; children: ReactNode }>(
  function FocusBox({ borderColor, style, children }, ref) {
    return (
      <Animated.View ref={ref} style={[style, styles.ring, { borderColor }]}>
        {children}
      </Animated.View>
    );
  },
);

/**
 * A text input that draws its own green focus border. Use it wherever the input is the box.
 * Inputs that sit inside a larger box use useFocusRing with FocusBox instead.
 */
export const FocusInput = forwardRef<ComponentRef<typeof AnimatedTextInput>, TextInputProps>(function FocusInput({ style, onFocus, onBlur, ...rest }, ref) {
  const ring = useFocusRing();
  return (
    <AnimatedTextInput
      ref={ref}
      {...rest}
      style={[style, styles.ring, { borderColor: ring.borderColor }]}
      onFocus={(e) => {
        ring.setFocused(true);
        onFocus?.(e);
      }}
      onBlur={(e) => {
        ring.setFocused(false);
        onBlur?.(e);
      }}
    />
  );
});

const styles = themedStyles(() => StyleSheet.create({
  ring: { borderWidth: 1.5 },
}));
