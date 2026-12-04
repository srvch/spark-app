import { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, space, themedStyles } from '../theme';

const CONFETTI = [colors.primary, '#7FE0BE', '#E8702A', '#F5B66A', '#5B8DEF', '#B45FD6', '#FFFFFF'];
const PIECES = 34;
const AUTO_CLOSE_MS = 4500;

type Piece = {
  x: number;
  delay: number;
  sway: number;
  spin: Animated.Value;
  fall: Animated.Value;
  color: string;
  kind: 'dot' | 'bar' | 'ring';
  size: number;
};

/**
 * Shown when someone joins a Spark: a glowing badge that pulses, a card with the details,
 * a button to say hi in the chat, and confetti falling across the screen.
 */
export function Celebration({
  visible,
  title,
  subtitle,
  onChat,
  onDone,
}: {
  visible: boolean;
  title: string;
  subtitle: string;
  onChat?: () => void;
  onDone: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const card = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;
  const pieces = useRef<Piece[]>(
    Array.from({ length: PIECES }, (_, i) => ({
      x: Math.random() * width,
      delay: Math.random() * 500,
      sway: (Math.random() - 0.5) * 140,
      spin: new Animated.Value(0),
      fall: new Animated.Value(0),
      color: CONFETTI[i % CONFETTI.length],
      kind: (['dot', 'bar', 'ring'] as const)[i % 3],
      size: 7 + Math.random() * 8,
    })),
  ).current;

  useEffect(() => {
    if (!visible) return;
    card.setValue(0);
    fade.setValue(0);
    pulse.setValue(0);
    pieces.forEach((p) => {
      p.fall.setValue(0);
      p.spin.setValue(0);
    });

    const intro = Animated.parallel([
      Animated.timing(fade, { toValue: 1, duration: 220, useNativeDriver: true }),
      Animated.spring(card, { toValue: 1, friction: 6, tension: 80, useNativeDriver: true }),
    ]);
    const ring = Animated.loop(Animated.timing(pulse, { toValue: 1, duration: 1400, easing: Easing.out(Easing.ease), useNativeDriver: true }));
    const confetti = Animated.stagger(
      25,
      pieces.map((p) =>
        Animated.sequence([
          Animated.delay(p.delay),
          Animated.parallel([
            Animated.timing(p.fall, { toValue: 1, duration: 2600, easing: Easing.in(Easing.quad), useNativeDriver: true }),
            Animated.loop(Animated.timing(p.spin, { toValue: 1, duration: 1000, easing: Easing.linear, useNativeDriver: true })),
          ]),
        ]),
      ),
    );
    Animated.parallel([intro, confetti]).start();
    ring.start();

    const t = setTimeout(onDone, AUTO_CLOSE_MS);
    return () => {
      clearTimeout(t);
      ring.stop();
    };
  }, [visible]);

  if (!visible) return null;

  const ringScale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.9] });
  const ringOpacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0] });

  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.wrap, { opacity: fade }]} pointerEvents="box-none">
      <Pressable style={StyleSheet.absoluteFill} onPress={onDone} accessibilityRole="button" accessibilityLabel="Close">
        <View style={styles.dim} />
      </Pressable>

      {pieces.map((p, i) => {
        const translateY = p.fall.interpolate({ inputRange: [0, 1], outputRange: [-40, height + 40] });
        const translateX = p.fall.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, p.sway, p.sway * 0.4] });
        const rotate = p.spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
        const isBar = p.kind === 'bar';
        const isRing = p.kind === 'ring';
        return (
          <Animated.View
            key={i}
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: p.x,
              top: 0,
              width: isBar ? p.size * 0.5 : p.size,
              height: isBar ? p.size * 1.6 : p.size,
              borderRadius: isBar ? 2 : p.size / 2,
              backgroundColor: isRing ? 'transparent' : p.color,
              borderWidth: isRing ? 2.5 : 0,
              borderColor: p.color,
              transform: [{ translateY }, { translateX }, { rotate }],
            }}
          />
        );
      })}

      <View style={styles.center} pointerEvents="box-none">
        <Animated.View style={[styles.card, { transform: [{ scale: card }], opacity: card }]}>
          <View style={styles.badgeWrap}>
            <Animated.View style={[styles.pulse, { transform: [{ scale: ringScale }], opacity: ringOpacity }]} />
            <View style={styles.badge}>
              <Ionicons name="checkmark" size={36} color={colors.onPrimary} />
            </View>
          </View>
          <Text style={styles.kicker}>SPARK JOINED</Text>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.subtitle}>{subtitle}</Text>

          {onChat && (
            <Pressable onPress={onChat} accessibilityRole="button" style={({ pressed }) => [styles.chatBtn, pressed && styles.pressed]}>
              <Ionicons name="chatbubble-ellipses" size={17} color={colors.onPrimary} />
              <Text style={styles.chatText}>Say hi in chat</Text>
            </Pressable>
          )}
          <Pressable onPress={onDone} accessibilityRole="button" hitSlop={8}>
            <Text style={styles.later}>Maybe later</Text>
          </Pressable>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  wrap: { zIndex: 50 },
  dim: { flex: 1, backgroundColor: 'rgba(14,23,20,0.3)' },
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  card: { backgroundColor: colors.surface, borderRadius: 30, paddingVertical: space.xl + 4, paddingHorizontal: space.xl, alignItems: 'center', gap: space.sm, width: '100%', maxWidth: 330 },
  badgeWrap: { width: 96, height: 96, alignItems: 'center', justifyContent: 'center', marginBottom: space.sm },
  pulse: { position: 'absolute', width: 72, height: 72, borderRadius: 36, backgroundColor: colors.primary },
  badge: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', shadowColor: colors.primary, shadowOpacity: 0.35, shadowRadius: 14, shadowOffset: { width: 0, height: 6 } },
  kicker: { fontSize: 12, fontWeight: '700', letterSpacing: 1, color: colors.primary },
  title: { fontSize: 26, fontWeight: '800', color: colors.ink, letterSpacing: -0.6 },
  subtitle: { fontSize: 15, color: colors.muted, textAlign: 'center', lineHeight: 21 },
  chatBtn: { marginTop: space.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 52, width: '100%', borderRadius: radius.lg, backgroundColor: colors.primary },
  chatText: { fontSize: 16, fontWeight: '700', color: colors.onPrimary },
  later: { fontSize: 14, fontWeight: '700', color: colors.muted, paddingVertical: 6 },
  pressed: { opacity: 0.85 },
}));
