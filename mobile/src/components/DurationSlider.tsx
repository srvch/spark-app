import { useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { colors, space, themedStyles } from '../theme';

const MIN = 30;
const MAX = 240;
const STEP = 15;
const LANDMARKS = [30, 60, 120, 180, 240];

/**
 * A slider for a Spark's length: drag or tap, in 15-minute steps from 30 to 240 minutes.
 * Built on PanResponder so it needs no native module.
 */
export function DurationSlider({ value, onChange }: { value: number; onChange: (minutes: number) => void }) {
  const [width, setWidth] = useState(0);
  const widthRef = useRef(0);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const valueRef = useRef(value);
  valueRef.current = value;
  // Where the knob was when the finger went down. Dragging moves from here by the finger's distance.
  const startX = useRef(0);

  const ratio = (v: number) => (v - MIN) / (MAX - MIN);
  const fromX = (x: number) => {
    const clamped = Math.min(Math.max(x / widthRef.current, 0), 1);
    const raw = MIN + clamped * (MAX - MIN);
    return Math.min(MAX, Math.max(MIN, Math.round(raw / STEP) * STEP));
  };

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        startX.current = ratio(valueRef.current) * widthRef.current;
      },
      // gestureState.dx is measured from the touch start, so it stays steady while the knob moves.
      onPanResponderMove: (_, g) => onChangeRef.current(fromX(startX.current + g.dx)),
    }),
  ).current;

  const onLayout = (e: LayoutChangeEvent) => {
    widthRef.current = e.nativeEvent.layout.width;
    setWidth(e.nativeEvent.layout.width);
  };

  const knobLeft = ratio(value) * width;

  return (
    <View style={styles.wrap}>
      <View style={styles.touch} onLayout={onLayout} {...pan.panHandlers} accessibilityRole="adjustable" accessibilityLabel="Duration" accessibilityValue={{ min: MIN, max: MAX, now: value }}>
        <View style={styles.track} />
        <View style={[styles.fill, { width: knobLeft }]} />
        <View style={[styles.knob, { left: knobLeft }]} />
      </View>
      <View style={styles.landmarks}>
        {LANDMARKS.map((m) => (
          <Pressable
            key={m}
            onPress={() => onChange(m)}
            accessibilityRole="button"
            accessibilityLabel={`${m} minutes`}
            hitSlop={8}
            style={[styles.mark, { left: ratio(m) * width }]}
          >
            <Text style={[styles.markText, m === value && styles.markOn]}>{m}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const KNOB = 26;
const styles = themedStyles(() => StyleSheet.create({
  wrap: { paddingHorizontal: space.sm, paddingTop: space.sm, paddingBottom: space.md, gap: space.sm },
  touch: { height: 40, justifyContent: 'center' },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.chip },
  fill: { position: 'absolute', left: 0, height: 6, borderRadius: 3, backgroundColor: colors.primary },
  knob: {
    position: 'absolute',
    width: KNOB,
    height: KNOB,
    borderRadius: KNOB / 2,
    backgroundColor: colors.surface,
    borderWidth: 3,
    borderColor: colors.primary,
    marginLeft: -KNOB / 2,
    shadowColor: colors.dark,
    shadowOpacity: 0.15,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  landmarks: { height: 22 },
  mark: { position: 'absolute', transform: [{ translateX: -16 }], width: 32, alignItems: 'center' },
  markText: { fontSize: 12, fontWeight: '600', color: colors.muted },
  markOn: { color: colors.primary, fontWeight: '800' },
}));
