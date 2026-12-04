import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, Dimensions, Image, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';
import { api, ApiError } from '../api';
import { SparkArt } from '../components/SparkArt';
import { CATEGORY_IMAGE } from '../categoryImages';
import { API_URL, CATEGORY_LABEL, FALLBACK_LOCATION, type Category } from '../config';
import { currentPoint, type Point } from '../location';
import { useBrowsePlace } from '../areaStore';
import type { NavigationLike } from '../navigation';
import { colors, radius, space, themedStyles } from '../theme';
import type { SparkSummary } from '../types';
import { fullWhen } from './SparkScreen';
import { formatWhen } from '../components/SparkCard';
import { loadFilters } from '../browsePrefs';
import { DEFAULT_FILTERS, type Filters } from './BrowseScreen';

const PASSED_KEY = 'passed_sparks';
const MAX_PASSED = 300;
const WIDTH = Dimensions.get('window').width;
const THRESHOLD = 110;

type Action = 'pass' | 'interest';

async function readPassed(): Promise<string[]> {
  try {
    const raw = await SecureStore.getItemAsync(PASSED_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

async function writePassed(ids: string[]): Promise<void> {
  try {
    await SecureStore.setItemAsync(PASSED_KEY, JSON.stringify(ids.slice(-MAX_PASSED)));
  } catch {
    // Passing still works for this session if storage is unavailable.
  }
}

/**
 * Swipe through Sparks one at a time. Swipe right, or tap the heart, to show interest. Swipe left, or tap X,
 * to pass. Passing is remembered on this phone, so you don't see the same Spark again. Rewind undoes the last choice.
 */
/** The content of one Spark card in the deck. */
function SparkFace({ spark }: { spark: SparkSummary }) {
  return (
    <>
            <View style={styles.art}>
              {spark.hasCover ? (
                <Image source={{ uri: `${API_URL}/sparks/${spark.id}/cover` }} style={styles.artCover} resizeMode="cover" />
              ) : (
                <>
                  {/* The same category illustration the home screen uses, with the category icon on top. */}
                  <SparkArt category={spark.category as Category} style={styles.artFill} />
                  {CATEGORY_IMAGE[spark.category as Category] && (
                    <Image source={CATEGORY_IMAGE[spark.category as Category]} style={styles.artImage} resizeMode="contain" />
                  )}
                </>
              )}
            </View>
            <Text style={styles.kicker}>
              {CATEGORY_LABEL[spark.category as Category] ?? spark.category} · {formatWhen(spark.startsAt)}
            </Text>
            <Text style={styles.cardTitle}>{spark.title}</Text>
            <View style={styles.infoGrid}>
              <View style={[styles.infoCell, styles.infoWhere]}>
                <Text style={styles.infoLabel}>Where</Text>
                <Text style={styles.infoValue}>
                  {spark.areaLabel}
                  {typeof spark.distanceM === 'number' ? ` · ${spark.distanceM < 1000 ? `${spark.distanceM} m` : `${(spark.distanceM / 1000).toFixed(1)} km`}` : ''}
                </Text>
              </View>
              <View style={styles.infoCell}>
                <Text style={styles.infoLabel}>Spots</Text>
                <Text style={styles.infoValue}>
                  {Math.max(0, spark.capacity - spark.joinedCount)} of {spark.capacity}
                </Text>
              </View>
            </View>
            <Text style={styles.hint}>The venue is shared once you join.</Text>
    </>
  );
}

export function SwipeScreen({ navigation }: { navigation: NavigationLike }) {
  const place = useBrowsePlace();
  const insets = useSafeAreaInsets();
  const [queue, setQueue] = useState<SparkSummary[] | null>(null);
  const [history, setHistory] = useState<{ spark: SparkSummary; action: Action }[]>([]);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  // The filters chosen on the Browse list. They shape the deck.
  const [filters, setFilters] = useState<Filters | null>(null);
  const x = useRef(new Animated.Value(0)).current;
  // Height of the top card, so the cards behind match it.
  const [cardH, setCardH] = useState(0);
  const decideRef = useRef<(a: Action) => void>(() => undefined);

  useEffect(() => {
    void loadFilters(DEFAULT_FILTERS).then(setFilters);
  }, []);

  useEffect(() => {
    if (!filters) return;
    let alive = true;
    void (async () => {
      try {
        let point: Point = place ? { lat: place.lat, lng: place.lng } : FALLBACK_LOCATION;
        if (!place) point = (await currentPoint().catch(() => ({ point: FALLBACK_LOCATION, denied: true }))).point;
        const params = new URLSearchParams({
          lat: String(point.lat),
          lng: String(point.lng),
          radiusM: String(filters.radiusKm * 1000),
          sort: filters.sort,
          when: filters.when,
          verifiedOnly: String(filters.verifiedOnly),
          hasSpots: String(filters.hasSpots),
          limit: '30',
        });
        const page = await api<{ items: SparkSummary[] }>(`/sparks/feed?${params}`);
        const passed = new Set(await readPassed());
        if (alive) setQueue(page.items.filter((s) => !passed.has(s.id)));
      } catch (e) {
        if (alive) {
          setQueue([]);
          setError(e instanceof ApiError ? e.message : 'Could not load Sparks');
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [place, reloadKey, filters]);

  // Forget the passes on this phone, so the passed Sparks come back into the deck.
  async function showPassedAgain() {
    try {
      await SecureStore.deleteItemAsync(PASSED_KEY);
    } catch {
      // If storage can't be cleared, the reload still shows what it can.
    }
    setQueue(null);
    setReloadKey((k) => k + 1);
  }

  function decide(action: Action) {
    const top = queue?.[0];
    if (!top) return;
    Animated.timing(x, { toValue: action === 'interest' ? WIDTH : -WIDTH, duration: 200, useNativeDriver: true }).start(() => {
      x.setValue(0);
      setQueue((q) => (q ?? []).slice(1));
      setHistory((h) => [{ spark: top, action }, ...h].slice(0, 10));
    });
    if (action === 'pass') {
      void readPassed().then((ids) => writePassed([...ids.filter((i) => i !== top.id), top.id]));
    } else {
      api(`/sparks/${top.id}/interest`, { method: 'POST' }).catch((e) => {
        Alert.alert(
          'Could not show interest',
          e instanceof ApiError && e.code === 'interest_limit'
            ? "You've reached today's limit. Host Pro lets you show interest in more Sparks."
            : e instanceof ApiError
              ? e.message
              : 'Try again in a moment.',
        );
      });
    }
  }
  decideRef.current = decide;

  // Undo the last swipe. Free for everyone.
  async function rewind() {
    const last = history[0];
    if (!last) return;
    setHistory((h) => h.slice(1));
    if (last.action === 'pass') {
      const ids = await readPassed();
      await writePassed(ids.filter((i) => i !== last.spark.id));
    } else {
      await api(`/sparks/${last.spark.id}/interest`, { method: 'DELETE' }).catch(() => undefined);
    }
    setQueue((q) => [last.spark, ...(q ?? [])]);
  }

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderMove: (_, g) => x.setValue(g.dx),
      onPanResponderRelease: (_, g) => {
        if (g.dx > THRESHOLD) decideRef.current('interest');
        else if (g.dx < -THRESHOLD) decideRef.current('pass');
        else Animated.spring(x, { toValue: 0, useNativeDriver: true, bounciness: 6 }).start();
      },
      onPanResponderTerminate: () => Animated.spring(x, { toValue: 0, useNativeDriver: true }).start(),
    }),
  ).current;

  const top = queue?.[0];
  const rotate = x.interpolate({ inputRange: [-WIDTH, 0, WIDTH], outputRange: ['-12deg', '0deg', '12deg'] });

  return (
    <View style={[styles.screen, { paddingTop: insets.top + space.sm }]}>
      <View style={styles.header}>
        <Pressable onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="Close swipe view" style={styles.close}>
          <Ionicons name="close" size={22} color={colors.ink} />
        </Pressable>
        <Text style={styles.title}>Swipe</Text>
        <View style={styles.spacer} />
      </View>


      {queue === null ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : top ? (
        <View style={styles.stage}>
          <View style={styles.deck}>
            {/* The cards behind are plain shapes the same height as the top card. Scaling a full copy
                narrows its text, so the copy wraps taller and its text shows below the top card. */}
            {queue.slice(1, 3).map((s, i) => {
              const depth = i + 1;
              return (
                <View key={s.id} pointerEvents="none" style={[styles.card, styles.cardBehind, { height: cardH || undefined, zIndex: 4 - depth, transform: [{ translateY: depth * 12 }, { scale: 1 - depth * 0.04 }] }]} />
              );
            })}
            <Animated.View onLayout={(e) => setCardH(e.nativeEvent.layout.height)} {...pan.panHandlers} style={[styles.card, { zIndex: 10 }, { transform: [{ translateX: x }, { rotate }] }]}>
              <SparkFace spark={top} />
            </Animated.View>
          </View>

          <View style={styles.actions}>
            <Pressable onPress={() => decide('pass')} accessibilityRole="button" accessibilityLabel="Pass" style={[styles.round, styles.roundPass]}>
              <Ionicons name="close" size={30} color={colors.muted} />
            </Pressable>
            <Pressable onPress={() => void rewind()} accessibilityRole="button" accessibilityLabel="Rewind" style={[styles.round, styles.roundSmall]}>
              <Ionicons name="arrow-undo" size={20} color={colors.ink} />
            </Pressable>
            <Pressable onPress={() => decide('interest')} accessibilityRole="button" accessibilityLabel="I'm interested" style={[styles.round, styles.roundYes]}>
              <Ionicons name="heart" size={30} color={colors.onPrimary} />
            </Pressable>
          </View>
          <Text style={styles.hint}>Swipe right if you're interested, left to pass</Text>
        </View>
      ) : (
        <View style={styles.center}>
          <Text style={styles.doneTitle}>{error ? 'Could not load Sparks' : "You're all caught up"}</Text>
          <Text style={styles.doneBody}>{error || 'You have seen the Sparks near you. Check back later, or go back to the list.'}</Text>
          {!error && (
            <Pressable onPress={() => void showPassedAgain()} accessibilityRole="button" style={styles.secondaryButton}>
              <Text style={styles.secondaryButtonText}>Show passed Sparks again</Text>
            </Pressable>
          )}
          <Pressable onPress={() => navigation.goBack()} accessibilityRole="button" style={styles.doneButton}>
            <Text style={styles.doneButtonText}>Back to the list</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: space.lg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.sm },
  close: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  spacer: { width: 40, height: 40 },
  secondaryButton: { height: 46, paddingHorizontal: 22, borderRadius: radius.lg, borderWidth: 0.5, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', marginTop: space.sm },
  secondaryButtonText: { color: colors.primary, fontSize: 15, fontWeight: '700' },
  title: { fontSize: 17, fontWeight: '800', color: colors.ink },
  toggleItem: { paddingHorizontal: 18, height: 34, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  toggleOn: { backgroundColor: colors.surface },
  toggleText: { fontSize: 14, fontWeight: '700', color: colors.muted },
  toggleTextOn: { color: colors.ink },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.sm, padding: space.xl },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.md, paddingBottom: space.xl },
  deck: { width: '100%', height: 500 },
  cardTitle: { fontSize: 26, fontWeight: '800', color: colors.ink, letterSpacing: -0.5, marginTop: space.xs },
  card: { position: 'absolute', top: 0, left: 20, right: 20, backgroundColor: colors.surface, borderRadius: 28, padding: space.xl, gap: 8, shadowColor: colors.dark, shadowOpacity: 0.14, shadowRadius: 18, shadowOffset: { width: 0, height: 10 }, elevation: 3 },
  cardBehind: { opacity: 0.96 },
  art: { height: 170, borderRadius: radius.lg, backgroundColor: colors.primarySoft, overflow: 'hidden', marginBottom: space.sm },
  artFill: { borderRadius: radius.lg },
  artImage: { position: 'absolute', alignSelf: 'center', top: 43, width: 84, height: 84 },
  artCover: { width: '100%', height: '100%', borderRadius: radius.lg },
  kicker: { fontSize: 12, fontWeight: '700', color: colors.primary, letterSpacing: 0.4 },
  meta: { fontSize: 14, color: colors.muted },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space.xl, marginTop: space.sm },
  round: { width: 68, height: 68, borderRadius: 34, alignItems: 'center', justifyContent: 'center' },
  roundPass: { backgroundColor: colors.surface },
  roundYes: { backgroundColor: colors.primary },
  roundSmall: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.surface },
  hint: { fontSize: 12, color: colors.muted, marginTop: space.xs },
  infoGrid: { flexDirection: 'row', gap: space.md, marginTop: space.sm, paddingTop: space.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  infoCell: { flex: 1, gap: 2 },
  infoWhere: { flex: 3 },
  infoLabel: { fontSize: 12, fontWeight: '600', color: colors.muted },
  infoValue: { fontSize: 15, fontWeight: '700', color: colors.ink },
  doneTitle: { fontSize: 20, fontWeight: '800', color: colors.ink },
  doneBody: { fontSize: 14, color: colors.muted, textAlign: 'center', lineHeight: 20 },
  doneButton: { height: 46, paddingHorizontal: 22, borderRadius: radius.lg, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginTop: space.sm },
  doneButtonText: { color: colors.onPrimary, fontSize: 15, fontWeight: '700' },
}));
