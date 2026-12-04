import { useEffect, useState } from 'react';
import { Dimensions, Pressable, StyleSheet, Text, View } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { measureTarget, type Rect } from '../tour/targets';
import { colors, radius, space, themedStyles } from '../theme';

const KEY = 'tour_v2_done';
const { width: W, height: H } = Dimensions.get('window');
const DIM = 'rgba(14,23,20,0.62)';
const BUBBLE_H = 190;
const MAX_SPOT = 72; // largest spotlight radius, so wide rows still read as a bubble
const SCREEN_DIAG = Math.hypot(W, H) + 10;

/** Points the new user at the parts of the app that matter most, one at a time. */
const STEPS: { target: string; title: string; body: string }[] = [
  { target: 'search', title: 'Search here', body: 'Look up Sparks, places, or people near you.' },
  { target: 'categories', title: 'Pick a category', body: 'Tap a category to see what is on in that group.' },
  { target: 'sparks', title: 'Browse Sparks', body: 'Sparks starting soon are listed here. Tap one to see details and join.' },
  { target: 'create', title: 'Start your own', body: 'Tap + to host a Spark. People nearby can join.' },
  { target: 'chats', title: 'Your chats', body: 'Sparks you host or have joined show up here.' },
];

/** A short guided tour, shown once after sign-in. Each step dims the screen and spotlights one area in a circle. */
export function FirstRunTour({ ready }: { ready: boolean }) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);

  useEffect(() => {
    if (!ready) return;
    void (async () => {
      try {
        if (!(await SecureStore.getItemAsync(KEY))) setOpen(true);
      } catch {
        // Unreadable storage: skip the tour rather than block the app.
      }
    })();
  }, [ready]);

  // Measure the spotlighted area each time the step changes. Skip steps whose area isn't on screen.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      const r = await measureTarget(STEPS[step].target);
      if (cancelled) return;
      if (!r) {
        if (step < STEPS.length - 1) setStep(step + 1);
        else void finish();
        return;
      }
      setRect(r);
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [open, step]);

  async function finish() {
    setOpen(false);
    setRect(null);
    try {
      await SecureStore.setItemAsync(KEY, '1');
    } catch {
      // Showing it again next time is harmless.
    }
  }

  if (!open || !rect) return null;
  const s = STEPS[step];
  const last = step === STEPS.length - 1;

  // The spotlight is a circle centred on the area, sized to hold it.
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  const spot = Math.min(Math.hypot(rect.w, rect.h) / 2 + 10, MAX_SPOT);
  // The bubble goes below the spotlight, unless there isn't room, then above it.
  const below = cy + spot + BUBBLE_H + space.md < H;
  const bubbleTop = below ? cy + spot + space.md : Math.max(space.xl, cy - spot - space.md - BUBBLE_H);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {/* A huge ring of dim colour whose inner edge is the spotlight circle. */}
      <View
        pointerEvents="none"
        style={[
          styles.dimRing,
          {
            left: cx - SCREEN_DIAG,
            top: cy - SCREEN_DIAG,
            width: SCREEN_DIAG * 2,
            height: SCREEN_DIAG * 2,
            borderRadius: SCREEN_DIAG,
            borderWidth: SCREEN_DIAG - spot,
          },
        ]}
      />
      <View
        pointerEvents="none"
        style={[styles.glow, { left: cx - spot, top: cy - spot, width: spot * 2, height: spot * 2, borderRadius: spot }]}
      />

      <View style={[styles.bubble, { top: bubbleTop }]}>
        <View style={styles.stepRow}>
          <Text style={styles.count}>{step + 1} of {STEPS.length}</Text>
          <Pressable onPress={finish} accessibilityRole="button" hitSlop={8}>
            <Text style={styles.skip}>Skip</Text>
          </Pressable>
        </View>
        <Text style={styles.title}>{s.title}</Text>
        <Text style={styles.body}>{s.body}</Text>
        <Pressable
          onPress={() => (last ? finish() : setStep(step + 1))}
          accessibilityRole="button"
          style={({ pressed }) => [styles.cta, pressed && styles.pressed]}
        >
          <Text style={styles.ctaText}>{last ? 'Got it' : 'Next'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  dimRing: { position: 'absolute', borderColor: DIM, backgroundColor: 'transparent' },
  glow: { position: 'absolute', borderWidth: 3, borderColor: colors.onPrimary, shadowColor: colors.primary, shadowOpacity: 0.6, shadowRadius: 14 },
  bubble: { position: 'absolute', left: space.xl, right: space.xl, backgroundColor: colors.surface, borderRadius: 24, padding: space.xl, gap: 6 },
  stepRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  count: { fontSize: 12, fontWeight: '700', color: colors.primary, letterSpacing: 0.5 },
  skip: { fontSize: 14, fontWeight: '700', color: colors.muted },
  title: { fontSize: 19, fontWeight: '800', color: colors.ink, letterSpacing: -0.3 },
  body: { fontSize: 15, color: colors.muted, lineHeight: 21 },
  cta: { marginTop: space.sm, height: 46, borderRadius: radius.lg, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  ctaText: { color: colors.onPrimary, fontSize: 16, fontWeight: '700' },
  pressed: { opacity: 0.85 },
}));
