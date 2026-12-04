import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, Dimensions, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Mask, Path, Rect, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { api, ApiError } from '../api';
import type { RootProps } from '../navigation';
import { currentPoint } from '../location';
import { formatWhen } from '../components/SparkCard';
import { colors, radius, space, themedStyles } from '../theme';

type Pick = {
  id: string;
  title: string;
  category: string;
  areaLabel: string;
  startsAt: string;
  endsAt: string;
  spotsLeft: number;
  distanceM: number;
  hostRating: number | null;
  reasons: string[];
};
type Result = { spark: Pick | null; shufflesLeft: number };

const COLS = 12;
const ROWS = 14;
const REVEAL_AT = 0.4;
const CARD_W = Math.min(342, Dimensions.get('window').width - 48);
const CARD_H = 430;
const TILE_W = CARD_W / COLS;
const TILE_H = CARD_H / ROWS;
/** How wide the scratch is, in points. A real coin-width stroke. */
const BRUSH = 38;
const MAX_POINTS = 500;

/**
 * A surprise Spark, picked for you. You scratch a card to see it. The Spark is picked while you scratch,
 * so it is ready when the card is clear. The venue stays hidden until you join.
 */
export function MysterySparkScreen({ navigation }: RootProps<'Mystery'>) {
  const insets = useSafeAreaInsets();
  const [phase, setPhase] = useState<'scratch' | 'reveal' | 'none'>('scratch');
  const [result, setResult] = useState<Result | null>(null);
  const [cleared, setCleared] = useState<Set<number>>(new Set());
  // The path the finger has drawn, as SVG points. It is the mask that reveals the card.
  const [trail, setTrail] = useState<{ x: number; y: number }[]>([]);
  const [round, setRound] = useState(0);
  // The card is measured on touch, so the scratch position is always right.
  const cardRef = useRef<any>(null);
  // Depth and motion: the card tilts toward the finger, springs up on reveal, and the foil fades away.
  const tiltX = useRef(new Animated.Value(0)).current;
  const tiltY = useRef(new Animated.Value(0)).current;
  const reveal = useRef(new Animated.Value(0)).current;
  const foilFade = useRef(new Animated.Value(1)).current;
  const burst = useRef(new Animated.Value(0)).current;
  const shine = useRef(new Animated.Value(0)).current;
  const actionsIn = useRef(new Animated.Value(0)).current;
  const [foilOn, setFoilOn] = useState(true);
  const cardBox = useRef({ x: 0, y: 0 });

  const find = useCallback(async (reshuffle: boolean) => {
    setPhase('scratch');
    setResult(null);
    setCleared(new Set());
    setTrail([]);
    setRound((r) => r + 1);
    setFoilOn(true);
    reveal.setValue(0);
    foilFade.setValue(1);
    burst.setValue(0);
    shine.setValue(0);
    actionsIn.setValue(0);
    tiltX.setValue(0);
    tiltY.setValue(0);
    try {
      const { point } = await currentPoint();
      const res = await api<Result>('/me/mystery', { method: 'POST', body: { lat: point.lat, lng: point.lng, reshuffle } });
      setResult(res);
      if (!res.spark) setPhase('none');
    } catch (e) {
      Alert.alert('Could not pick a Spark', e instanceof ApiError ? e.message : 'Try again in a moment.');
      if (navigation.canGoBack()) navigation.goBack();
    }
  }, [navigation]);

  useEffect(() => {
    void find(false);
  }, [find]);

  const progress = cleared.size / (COLS * ROWS);

  // Once the card is mostly clear and the Spark is ready, show it.
  useEffect(() => {
    if (phase === 'scratch' && result?.spark && progress >= REVEAL_AT) setPhase('reveal');
  }, [phase, result, progress]);

  // The reveal itself: the foil melts away, the card springs up, a little burst of sparkle, then the buttons arrive.
  useEffect(() => {
    if (phase !== 'reveal') return;
    Animated.sequence([
      Animated.parallel([
        Animated.timing(foilFade, { toValue: 0, duration: 380, useNativeDriver: true }),
        Animated.spring(reveal, { toValue: 1, friction: 8, tension: 90, useNativeDriver: true }),
        Animated.timing(shine, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(burst, { toValue: 1, duration: 700, useNativeDriver: true }),
      ]),
      Animated.timing(actionsIn, { toValue: 1, duration: 320, useNativeDriver: true }),
    ]).start(() => setFoilOn(false));
  }, [phase, foilFade, reveal, burst, shine, actionsIn]);

  const settleTilt = () => {
    Animated.parallel([
      Animated.spring(tiltX, { toValue: 0, friction: 7, useNativeDriver: true }),
      Animated.spring(tiltY, { toValue: 0, friction: 7, useNativeDriver: true }),
    ]).start();
  };

  /** Adds the finger's point to the trail, and marks the cells it passed for the progress. */
  function scratchAt(pageX: number, pageY: number) {
    const x = Math.min(CARD_W, Math.max(0, pageX - cardBox.current.x));
    const y = Math.min(CARD_H, Math.max(0, pageY - cardBox.current.y));
    setTrail((prev) => {
      const last = prev[prev.length - 1];
      if (last && Math.hypot(last.x - x, last.y - y) < 3) return prev;
      const next = prev.length >= MAX_POINTS ? prev.slice(prev.length - MAX_POINTS + 1) : prev.slice();
      next.push({ x, y });
      return next;
    });
    // Shift a few points toward the finger.
    tiltY.setValue(((x / CARD_W) - 0.5) * 12);
    tiltX.setValue(((y / CARD_H) - 0.5) * 12);
    const col = Math.floor(x / TILE_W);
    const row = Math.floor(y / TILE_H);
    setCleared((prev) => {
      const next = new Set(prev);
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const c = col + dc;
          const r = row + dr;
          if (c >= 0 && c < COLS && r >= 0 && r < ROWS) next.add(r * COLS + c);
        }
      }
      return next.size === prev.size ? prev : next;
    });
  }

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (evt) => {
          cardRef.current?.measureInWindow((x: number, y: number) => {
            cardBox.current = { x, y };
            scratchAt(evt.nativeEvent.pageX, evt.nativeEvent.pageY);
          });
        },
        onPanResponderMove: (evt) => scratchAt(evt.nativeEvent.pageX, evt.nativeEvent.pageY),
        onPanResponderRelease: () => settleTilt(),
        onPanResponderTerminate: () => settleTilt(),
      }),
    // The card's position is measured on touch, so the handler never goes stale.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const spark = result?.spark ?? null;
  return (
    <View style={[styles.screen, { paddingTop: insets.top + space.sm, paddingBottom: insets.bottom + space.md }]}>
      <View style={styles.top}>
        <Pressable onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="Back" style={styles.iconBtn}>
          <Ionicons name="chevron-back" size={22} color={colors.ink} />
        </Pressable>
        <Text style={styles.kicker}>MYSTERY SPARK</Text>
        <View style={styles.iconBtn} />
      </View>

      {phase === 'none' && (
        <View style={styles.flex}>
          <View style={styles.center}>
            <View style={styles.noneIcon}>
              <Ionicons name="search-outline" size={40} color={colors.primary} />
            </View>
            <Text style={styles.findTitle}>Nothing fits right now</Text>
            <Text style={styles.findSub}>No Sparks near you start when you are usually free. Try again later, or add more free times.</Text>
          </View>
          <View style={styles.actions}>
            <Pressable onPress={() => navigation.navigate('FreeTime')} accessibilityRole="button" style={styles.primary}>
              <Text style={styles.primaryText}>Edit my free times</Text>
            </Pressable>
            <Pressable onPress={() => navigation.goBack()} accessibilityRole="button" style={styles.secondary}>
              <Text style={styles.secondaryText}>Browse all Sparks</Text>
            </Pressable>
          </View>
        </View>
      )}

      {phase !== 'none' && (
        <View style={styles.flex}>
          <Text style={styles.findTitle}>{phase === 'reveal' ? 'Your surprise is ready' : 'Scratch to reveal'}</Text>
          <Text style={styles.findSub}>
            {phase === 'reveal' ? 'Picked for you from Sparks near you.' : result ? 'Rub the card with your finger.' : 'Finding the one that fits you…'}
          </Text>

          <Animated.View
            key={round}
            ref={cardRef}
            style={[
              styles.card,
              { width: CARD_W, height: CARD_H },
              {
                transform: [
                  // A small 2D shift toward the finger. 3D rotation distorted the foil mask, so it is not used.
                  { translateX: tiltY.interpolate({ inputRange: [-6, 6], outputRange: [-5, 5] }) },
                  { translateY: tiltX.interpolate({ inputRange: [-6, 6], outputRange: [-5, 5] }) },
                  { scale: reveal.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.025, 1] }) },
                ],
              },
            ]}
            {...panResponder.panHandlers}
          >
            <View style={styles.cardContent}>
              {spark ? (
                <>
                  <View style={styles.cardTop}>
                    <Text style={styles.tag}>{spark.category} · {formatWhen(spark.startsAt)}</Text>
                  </View>
                  <Text style={styles.title}>{spark.title}</Text>
                  <Text style={styles.place}>
                    {spark.areaLabel} · {spark.distanceM < 1000 ? `${spark.distanceM} m` : `${(spark.distanceM / 1000).toFixed(1)} km`} from you
                  </Text>
                  <View style={styles.facts}>
                    <View style={styles.fact}>
                      <Text style={styles.factLabel}>Spots</Text>
                      <Text style={styles.factValue}>{spark.spotsLeft} left</Text>
                    </View>
                    <View style={styles.fact}>
                      <Text style={styles.factLabel}>Host</Text>
                      <Text style={styles.factValue}>{spark.hostRating ? `${spark.hostRating.toFixed(1)} ★` : 'New host'}</Text>
                    </View>
                  </View>
                  <View style={styles.why}>
                    <Text style={styles.whyText}>
                      <Text style={styles.whyLead}>Why this one: </Text>
                      {spark.reasons.length > 0 ? spark.reasons.join(' · ') : 'Starting soon, near you'}
                    </Text>
                  </View>
                  <Text style={styles.venueNote}>The venue is shared after you join.</Text>
                </>
              ) : (
                <View style={styles.loading}>
                  <ActivityIndicator color={colors.primary} />
                  <Text style={styles.findSub}>Finding your Spark…</Text>
                </View>
              )}
            </View>

            {foilOn && (
              <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: foilFade }]}>
              <Svg pointerEvents="none" style={StyleSheet.absoluteFill} width={CARD_W} height={CARD_H}>
                <Defs>
                  <LinearGradient id={`foil${round}`} x1="0" y1="0" x2="1" y2="1">
                    <Stop offset="0" stopColor={colors.primary} />
                    <Stop offset="1" stopColor={colors.ink} />
                  </LinearGradient>
                  <Mask id={`mask${round}`}>
                    <Rect x="0" y="0" width={CARD_W} height={CARD_H} fill="white" />
                    {trail.length > 1 && (
                      <Path
                        d={trail.map((p, k) => `${k === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')}
                        stroke="black"
                        strokeWidth={BRUSH}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        fill="none"
                      />
                    )}
                    {trail.length === 1 && <Path d={`M${trail[0].x} ${trail[0].y} L${trail[0].x + 0.1} ${trail[0].y}`} stroke="black" strokeWidth={BRUSH} strokeLinecap="round" fill="none" />}
                  </Mask>
                </Defs>
                <Rect x="0" y="0" width={CARD_W} height={CARD_H} fill={`url(#foil${round})`} mask={`url(#mask${round})`} />
              </Svg>
              </Animated.View>
            )}
            {phase === 'scratch' && progress < 0.15 && (
              <View pointerEvents="none" style={styles.hint}>
                <Ionicons name="finger-print-outline" size={34} color={colors.onPrimary} />
                <Text style={styles.hintText}>Scratch here</Text>
              </View>
            )}
            {phase === 'reveal' && (
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.shine,
                  {
                    opacity: shine.interpolate({ inputRange: [0, 0.2, 0.8, 1], outputRange: [0, 1, 1, 0] }),
                    transform: [
                      { translateX: shine.interpolate({ inputRange: [0, 1], outputRange: [-CARD_W, CARD_W * 1.4] }) },
                      { rotate: '18deg' },
                    ],
                  },
                ]}
              />
            )}
            {phase === 'reveal' &&
              [0, 1, 2, 3, 4, 5].map((k) => {
                const angle = (k / 6) * Math.PI * 2;
                return (
                  <Animated.Text
                    key={`spark-${round}-${k}`}
                    pointerEvents="none"
                    style={[
                      styles.sparkle,
                      {
                        opacity: burst.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 1, 0] }),
                        transform: [
                          { translateX: burst.interpolate({ inputRange: [0, 1], outputRange: [0, Math.cos(angle) * 110] }) },
                          { translateY: burst.interpolate({ inputRange: [0, 1], outputRange: [0, Math.sin(angle) * 110] }) },
                        ],
                      },
                    ]}
                  >
                    ✦
                  </Animated.Text>
                );
              })}
          </Animated.View>

          {phase === 'reveal' && spark && (
            <Animated.View style={[styles.actions, { opacity: actionsIn, transform: [{ translateY: actionsIn.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }] }]}>
              <Pressable onPress={() => navigation.replace('Spark', { id: spark.id, title: spark.title })} accessibilityRole="button" style={styles.primary}>
                <Text style={styles.primaryText}>Let’s go</Text>
              </Pressable>
              {result && result.shufflesLeft > 0 && (
                <Pressable onPress={() => void find(true)} accessibilityRole="button" style={styles.secondary}>
                  <Text style={styles.secondaryText}>Shuffle again · {result.shufflesLeft} left</Text>
                </Pressable>
              )}
            </Animated.View>
          )}
        </View>
      )}
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: space.lg },
  flex: { flex: 1, width: '100%', alignItems: 'center', gap: space.sm, paddingTop: space.md },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  iconBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  kicker: { fontSize: 13, fontWeight: '800', color: colors.primary, letterSpacing: 0.4 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.sm, paddingHorizontal: space.md },
  findTitle: { fontSize: 24, fontWeight: '800', color: colors.ink, textAlign: 'center', letterSpacing: -0.5 },
  findSub: { fontSize: 15, color: colors.muted, textAlign: 'center', lineHeight: 21 },
  card: {
    borderRadius: radius.xl,
    backgroundColor: colors.surface,
    overflow: 'hidden',
    marginTop: space.md,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.45,
    shadowRadius: 26,
    elevation: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  shine: { position: 'absolute', top: -60, bottom: -60, width: 90, backgroundColor: 'rgba(255,255,255,0.22)' },
  sparkle: { position: 'absolute', left: '50%', top: '42%', fontSize: 16, color: colors.primary, marginLeft: -11 },
  cardContent: { flex: 1, padding: space.xl, gap: space.sm, justifyContent: 'center' },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  tag: { fontSize: 12, fontWeight: '700', color: colors.primary, flexShrink: 1 },
  title: { fontSize: 28, fontWeight: '800', color: colors.ink, letterSpacing: -0.7 },
  place: { fontSize: 15, color: colors.muted },
  facts: { flexDirection: 'row', gap: space.sm, marginTop: space.xs },
  fact: { flex: 1, borderRadius: radius.md, backgroundColor: colors.bg, padding: space.md, gap: 4 },
  factLabel: { fontSize: 12, color: colors.muted },
  factValue: { fontSize: 17, fontWeight: '800', color: colors.ink },
  why: { borderRadius: radius.md, backgroundColor: colors.primarySoft, padding: space.md },
  whyLead: { fontWeight: '800', color: colors.primary },
  whyText: { fontSize: 14, color: colors.ink, lineHeight: 20 },
  venueNote: { fontSize: 13, color: colors.faint, textAlign: 'center', marginTop: space.xs },
  loading: { alignItems: 'center', gap: space.sm },
  hint: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: space.xs },
  hintText: { fontSize: 16, fontWeight: '800', color: colors.onPrimary },
  actions: { alignSelf: 'stretch', gap: space.sm, marginTop: 'auto' },
  primary: { height: 56, borderRadius: radius.lg, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontSize: 17, fontWeight: '800', color: colors.onPrimary },
  secondary: { height: 50, borderRadius: radius.lg, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { fontSize: 15, fontWeight: '700', color: colors.ink },
  noneIcon: { width: 96, height: 96, borderRadius: 48, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
}));
