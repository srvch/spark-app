import { useRef, useState } from 'react';
import { Animated, PanResponder, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, themedStyles } from '../theme';

const KNOB = 48;
const PAD = 3;
const CONFIRM_AT = 0.85; // share of the track the knob must reach to confirm
const RESET_AFTER_MS = 1200; // how long the success state stays before the bar returns to rest

/**
 * A slide-to-confirm button: drag the knob to the end to act. Releasing early springs it back.
 * On success the bar fills, the knob becomes a check mark, and the bar pulses once.
 * Double-tapping also works, so VoiceOver users can activate it without dragging.
 */
export function SlideToCreate({
  label,
  busyLabel,
  successLabel,
  disabled,
  busy,
  onConfirm,
}: {
  label: string;
  busyLabel: string;
  successLabel: string;
  disabled: boolean;
  busy: boolean;
  onConfirm: () => void;
}) {
  const [width, setWidth] = useState(0);
  const widthRef = useRef(0);
  const offset = useRef(new Animated.Value(0)).current; // how far the knob has been dragged
  const done = useRef(new Animated.Value(0)).current; // 0 = resting, 1 = success
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled || busy;
  const confirmRef = useRef(onConfirm);
  confirmRef.current = onConfirm;
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const maxX = () => Math.max(0, widthRef.current - KNOB - PAD * 2);

  const reset = () => {
    Animated.parallel([
      Animated.spring(offset, { toValue: 0, useNativeDriver: true, bounciness: 6 }),
      Animated.timing(done, { toValue: 0, duration: 200, useNativeDriver: true }),
    ]).start();
  };

  const confirm = () => {
    // Slide the knob to the end, fill the bar and show the check, then hand over to the screen.
    Animated.sequence([
      Animated.timing(offset, { toValue: maxX(), duration: 100, useNativeDriver: true }),
      Animated.timing(done, { toValue: 1, duration: 320, useNativeDriver: true }),
    ]).start(() => {
      confirmRef.current();
      if (resetTimer.current) clearTimeout(resetTimer.current);
      resetTimer.current = setTimeout(reset, RESET_AFTER_MS);
    });
  };

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !disabledRef.current,
      onMoveShouldSetPanResponder: () => !disabledRef.current,
      onPanResponderMove: (_, g) => {
        offset.setValue(Math.min(Math.max(0, g.dx), maxX()));
      },
      onPanResponderRelease: (_, g) => {
        const x = Math.min(Math.max(0, g.dx), maxX());
        if (maxX() > 0 && x >= maxX() * CONFIRM_AT) confirm();
        else reset();
      },
      onPanResponderTerminate: reset,
    }),
  ).current;

  const onLayout = (e: LayoutChangeEvent) => {
    widthRef.current = e.nativeEvent.layout.width;
    setWidth(e.nativeEvent.layout.width);
  };

  const range = Math.max(1, maxX());
  const labelOpacity = Animated.multiply(
    offset.interpolate({ inputRange: [0, range], outputRange: [1, 0], extrapolate: 'clamp' }),
    done.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
  );
  const chevronOpacity = done.interpolate({ inputRange: [0, 0.5], outputRange: [1, 0], extrapolate: 'clamp' });
  // The fill slides in from the left with the drag, then stretches across the whole bar on success.
  const fillShift = Animated.add(
    Animated.subtract(offset, width),
    done.interpolate({ inputRange: [0, 1], outputRange: [0, width] }),
  );
  const pulse = done.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.03, 1] });
  const off = disabled || busy;

  return (
    <Animated.View
      onLayout={onLayout}
      style={[styles.track, off && styles.trackOff, { transform: [{ scale: pulse }] }]}
      {...pan.panHandlers}
      accessibilityRole="button"
      accessibilityLabel={busy ? busyLabel : label}
      accessibilityState={{ disabled: off, busy }}
      accessibilityActions={[{ name: 'activate', label }]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'activate' && !off) confirmRef.current();
      }}
    >
      <Animated.View style={[styles.fill, { width, transform: [{ translateX: fillShift }] }]} />
      <Animated.Text style={[styles.label, { opacity: labelOpacity }]}>{busy ? busyLabel : label}</Animated.Text>
      <Animated.View style={[styles.successWrap, { opacity: done }]} pointerEvents="none">
        <Ionicons name="checkmark-circle" size={20} color={colors.onPrimary} />
        <Text style={styles.successText}>{successLabel}</Text>
      </Animated.View>
      <Animated.View style={[styles.knob, { transform: [{ translateX: offset }] }]}>
        <Animated.View style={{ opacity: chevronOpacity }}>
          <Ionicons name={busy ? 'hourglass-outline' : 'chevron-forward'} size={22} color={colors.primary} />
        </Animated.View>
        <Animated.View style={[styles.checkWrap, { opacity: done }]}>
          <Ionicons name="checkmark" size={24} color={colors.primary} />
        </Animated.View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  track: {
    height: 54,
    borderRadius: radius.lg,
    backgroundColor: colors.primary,
    justifyContent: 'center',
    overflow: 'hidden',
    padding: PAD,
  },
  trackOff: { opacity: 0.4 },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: 'rgba(255,255,255,0.22)', borderRadius: radius.lg },
  label: { position: 'absolute', left: 0, right: 0, textAlign: 'center', color: colors.onPrimary, fontSize: 17, fontWeight: '700' },
  successWrap: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  successText: { color: colors.onPrimary, fontSize: 17, fontWeight: '700' },
  knob: {
    width: KNOB,
    height: KNOB,
    borderRadius: KNOB / 2,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.dark,
    shadowOpacity: 0.15,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  checkWrap: { position: 'absolute' },
}));
