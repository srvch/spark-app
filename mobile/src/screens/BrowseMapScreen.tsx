import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import MapView, { Circle, Marker, PROVIDER_GOOGLE, type Region } from 'react-native-maps';
import { Ionicons } from '@expo/vector-icons';
import { CATEGORIES, CATEGORY_LABEL, type Category } from '../config';
import { formatWhen, distanceLabel } from '../components/SparkCard';
import { api } from '../api';
import type { RootProps } from '../navigation';
import type { SparkSummary } from '../types';
import { colors, radius, space, themedStyles } from '../theme';

const MAX_RADIUS_KM = 25;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const TIP_W = 270;
const PIN_GAP = 28; // space between the top of a pin and the bottom of its tip

const WHEN_OPTIONS = [
  { key: 'any', label: 'Any day' },
  { key: 'today', label: 'Today' },
  { key: 'week', label: 'This week' },
] as const;
type When = (typeof WHEN_OPTIONS)[number]['key'];

type Cluster = { lat: number; lng: number; items: SparkSummary[] };

function inWhen(iso: string, when: When, now: Date): boolean {
  if (when === 'any') return true;
  const t = new Date(iso).getTime();
  if (when === 'today') return new Date(iso).toDateString() === now.toDateString();
  return t >= now.getTime() && t - now.getTime() <= WEEK_MS;
}

/** Groups Sparks that sit in the same small square of the current zoom level, so they show as one bubble. */
function clusterSparks(list: SparkSummary[], region: Region): Cluster[] {
  // A cell about as wide as a bubble (~40pt of a ~400pt-wide map), so bubbles never cover a neighbouring pin.
  const cell = Math.max(region.latitudeDelta, region.longitudeDelta) / 9;
  const groups = new Map<string, SparkSummary[]>();
  for (const s of list) {
    const key = `${Math.floor(s.lat / cell)}:${Math.floor(s.lng / cell)}`;
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  return [...groups.values()].map((items) => ({
    lat: items.reduce((sum, s) => sum + s.lat, 0) / items.length,
    lng: items.reduce((sum, s) => sum + s.lng, 0) / items.length,
    items,
  }));
}

/** Half the width of the visible map, in km, so a search covers what is on screen. */
function regionRadiusKm(region: Region): number {
  const latKm = (region.latitudeDelta * 111) / 2;
  const lngKm = (region.longitudeDelta * 111 * Math.cos((region.latitude * Math.PI) / 180)) / 2;
  return Math.min(MAX_RADIUS_KM, Math.max(1, Math.round(Math.max(latKm, lngKm) * 2) / 2));
}

/**
 * Full-screen map of Sparks: search area circle, filters, search-this-area, a tip on each pin
 * with its title and time, and numbered bubbles where Sparks overlap.
 */
export function BrowseMapScreen({ navigation, route }: RootProps<'BrowseMap'>) {
  const { lat, lng, radiusKm: startRadius, sparks: startSparks, mineIds = [] } = route.params;
  const startDelta = (startRadius * 2.5) / 111;
  const startRegion: Region = { latitude: lat, longitude: lng, latitudeDelta: startDelta, longitudeDelta: startDelta };

  const mapRef = useRef<MapView>(null);
  const { height: windowHeight } = useWindowDimensions();

  // The search: where it is centred and how far it reaches. Changed by "Search this area".
  const [center, setCenter] = useState({ lat, lng });
  const [maxRadius, setMaxRadius] = useState(startRadius);
  const [radiusKm, setRadiusKm] = useState(startRadius);
  const [loaded, setLoaded] = useState<SparkSummary[]>(startSparks);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');

  // What the map shows right now.
  const [region, setRegion] = useState<Region>(startRegion);
  const [searchedRegion, setSearchedRegion] = useState<Region>(startRegion);

  const [category, setCategory] = useState<Category | 'all'>('all');
  const [when, setWhen] = useState<When>('any');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [openCluster, setOpenCluster] = useState<SparkSummary[] | null>(null);

  const mine = useMemo(() => new Set(mineIds), [mineIds]);
  const visible = useMemo(() => {
    const now = new Date();
    return loaded.filter(
      (s) =>
        s.distanceM <= radiusKm * 1000 &&
        (category === 'all' || s.category === category) &&
        inWhen(s.startsAt, when, now),
    );
  }, [loaded, radiusKm, category, when]);
  const clusters = useMemo(() => clusterSparks(visible, region), [visible, region]);

  const selectedSpark = useMemo(() => visible.find((v) => v.id === selectedId) ?? null, [visible, selectedId]);

  // Where the selected pin sits on screen, so the tip can be drawn just above it. Follows the map as it moves.
  const [tipPoint, setTipPoint] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    if (!selectedSpark) {
      setTipPoint(null);
      return;
    }
    let cancelled = false;
    mapRef.current
      ?.pointForCoordinate({ latitude: selectedSpark.lat, longitude: selectedSpark.lng })
      .then((p) => {
        if (!cancelled) setTipPoint(p);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [selectedSpark, region]);

  // The map has moved away from the place the search was run for.
  const movedSinceSearch =
    Math.abs(region.latitude - searchedRegion.latitude) > searchedRegion.latitudeDelta * 0.15 ||
    Math.abs(region.longitude - searchedRegion.longitude) > searchedRegion.longitudeDelta * 0.15 ||
    Math.abs(region.latitudeDelta - searchedRegion.latitudeDelta) > searchedRegion.latitudeDelta * 0.3;
  const awayFromCenter =
    Math.abs(region.latitude - center.lat) > region.latitudeDelta * 0.15 ||
    Math.abs(region.longitude - center.lng) > region.longitudeDelta * 0.15;

  /** Loads the Sparks around `at` within `r` km, and makes that the new search area. */
  async function runSearch(at: { lat: number; lng: number }, r: number, shown: Region) {
    setSearching(true);
    setSearchError('');
    try {
      const params = new URLSearchParams({
        lat: String(at.lat),
        lng: String(at.lng),
        radiusM: String(r * 1000),
        sort: 'soonest',
        when: 'any',
        limit: '50',
        offset: '0',
      });
      const rows = await api<SparkSummary[]>(`/sparks?${params}`);
      setLoaded(rows);
      setCenter(at);
      setMaxRadius(r);
      setRadiusKm(r);
      setSearchedRegion(shown);
      setSelectedId(null);
    } catch {
      setSearchError('Could not search this area. Try again.');
    } finally {
      setSearching(false);
    }
  }

  function searchThisArea() {
    return runSearch({ lat: region.latitude, lng: region.longitude }, regionRadiusKm(region), region);
  }

  /** "+" widens within the loaded Sparks, and runs a new search past that edge. */
  function widenRadius() {
    const next = radiusKm + 1;
    if (next > MAX_RADIUS_KM || searching) return;
    if (next <= maxRadius) {
      setRadiusKm(next);
      return;
    }
    void runSearch(center, next, searchedRegion);
  }

  function recenter() {
    const d = (radiusKm * 2.5) / 111;
    mapRef.current?.animateToRegion({ latitude: center.lat, longitude: center.lng, latitudeDelta: d, longitudeDelta: d }, 400);
  }

  return (
    <View style={styles.screen}>
      <MapView
        ref={mapRef}
        provider={PROVIDER_GOOGLE}
        style={StyleSheet.absoluteFill}
        initialRegion={startRegion}
        onRegionChangeComplete={setRegion}
        onPress={() => setSelectedId(null)}
        showsUserLocation
      >
        {/* The search area: the radius the Sparks were loaded for */}
        <Circle
          center={{ latitude: center.lat, longitude: center.lng }}
          radius={radiusKm * 1000}
          strokeColor={colors.primary}
          strokeWidth={2}
          fillColor={`${colors.primary}22`}
        />
        {clusters.map((c) => {
          if (c.items.length > 1) {
            return (
              <Marker key={`c-${c.items[0].id}`} coordinate={{ latitude: c.lat, longitude: c.lng }} tracksViewChanges={false} zIndex={0} stopPropagation onPress={() => setOpenCluster(c.items)}>
                <View style={styles.cluster}>
                  <Text style={styles.clusterText}>{c.items.length}</Text>
                </View>
              </Marker>
            );
          }
          const s = c.items[0];
          const selected = s.id === selectedId;
          const own = mine.has(s.id);
          return (
            <Marker
              key={s.id}
              coordinate={{ latitude: s.lat, longitude: s.lng }}
              tracksViewChanges={false}
              zIndex={selected ? 2 : 1}
              stopPropagation
              onPress={() => setSelectedId(s.id)}
            >
              <View style={[styles.pin, own && styles.pinOwn, selected && styles.pinOn]}>
                <Ionicons name={own ? 'star' : 'people'} size={selected ? 20 : 16} color={colors.onPrimary} />
              </View>
            </Marker>
          );
        })}
      </MapView>

      {/* The tip for the selected pin: a normal view, so its close cross and tap-to-open work */}
      {selectedSpark && tipPoint ? (
        <View
          pointerEvents="box-none"
          style={[styles.tipAnchor, { left: tipPoint.x - TIP_W / 2, bottom: windowHeight - tipPoint.y + PIN_GAP }]}
        >
          <PinTip
            spark={selectedSpark}
            own={mine.has(selectedSpark.id)}
            onOpen={() => navigation.navigate('Spark', { id: selectedSpark.id, title: selectedSpark.title })}
            onClose={() => setSelectedId(null)}
          />
        </View>
      ) : null}

      {/* Filters: time and category, plus the search radius */}
      <View style={styles.topBar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {WHEN_OPTIONS.map((o) => (
            <Chip key={o.key} label={o.label} on={when === o.key} onPress={() => setWhen(o.key)} />
          ))}
          <Chip label="All" on={category === 'all'} onPress={() => setCategory('all')} />
          {CATEGORIES.map((c) => (
            <Chip key={c} label={CATEGORY_LABEL[c]} on={category === c} onPress={() => setCategory(c)} />
          ))}
        </ScrollView>
        <View style={styles.radiusPill}>
          <Pressable onPress={() => setRadiusKm((r) => Math.max(1, r - 1))} accessibilityRole="button" accessibilityLabel="Smaller radius" hitSlop={8} style={styles.stepBtn}>
            <Ionicons name="remove" size={16} color={colors.ink} />
          </Pressable>
          <Text style={styles.radiusText}>{`${radiusKm} km`}</Text>
          <Pressable onPress={widenRadius} disabled={searching || radiusKm >= MAX_RADIUS_KM} accessibilityRole="button" accessibilityLabel="Larger radius" hitSlop={8} style={styles.stepBtn}>
            <Ionicons name="add" size={16} color={colors.ink} />
          </Pressable>
        </View>
      </View>

      <Pressable onPress={() => { if (navigation.canGoBack()) navigation.goBack(); }} accessibilityRole="button" accessibilityLabel="Back to list" style={styles.close}>
        <Ionicons name="close" size={24} color={colors.ink} />
      </Pressable>

      {movedSinceSearch && (
        <Pressable onPress={() => void searchThisArea()} disabled={searching} accessibilityRole="button" style={styles.searchArea}>
          {searching ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.searchAreaText}>Search this area</Text>}
        </Pressable>
      )}
      {searchError !== '' && (
        <View style={styles.errorPill}>
          <Text style={styles.errorText}>{searchError}</Text>
        </View>
      )}

      {awayFromCenter && (
        <Pressable onPress={recenter} accessibilityRole="button" accessibilityLabel="Back to the search centre" style={styles.recenter}>
          <Ionicons name="locate-outline" size={20} color={colors.ink} />
        </Pressable>
      )}

      {visible.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyText}>No Sparks here. Try a wider radius or search this area.</Text>
        </View>
      ) : null}

      <Modal visible={openCluster !== null} transparent animationType="fade" onRequestClose={() => setOpenCluster(null)}>
        <Pressable style={styles.backdrop} onPress={() => setOpenCluster(null)} accessibilityLabel="Close" />
        <View style={styles.sheet}>
          <Text style={styles.sheetTitle}>{`${openCluster?.length ?? 0} Sparks here`}</Text>
          <ScrollView>
            {(openCluster ?? []).map((s) => (
              <Pressable
                key={s.id}
                onPress={() => {
                  setOpenCluster(null);
                  navigation.navigate('Spark', { id: s.id, title: s.title });
                }}
                accessibilityRole="button"
                style={styles.sheetRow}
              >
                <View style={styles.sheetText}>
                  <Text style={styles.sheetRowTitle} numberOfLines={1}>{s.title}</Text>
                  <Text style={styles.sheetRowMeta} numberOfLines={1}>{`${formatWhen(s.startsAt)} · ${s.areaLabel}`}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.muted} />
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} style={[styles.chip, on && styles.chipOn]}>
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

/** Tip shown when a pin is tapped: the Spark's details with a close cross. Tapping the tip opens the Spark. */
function PinTip({ spark, own, onOpen, onClose }: { spark: SparkSummary; own: boolean; onOpen: () => void; onClose: () => void }) {
  const left = Math.max(0, spark.capacity - spark.joinedCount);
  const category = CATEGORY_LABEL[spark.category as Category] ?? spark.category;
  return (
    <Pressable onPress={onOpen} accessibilityRole="button" style={styles.tip}>
      <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close" style={styles.tipClose}>
        <Ionicons name="close" size={16} color={colors.muted} />
      </Pressable>
      <Text style={styles.tipTitle} numberOfLines={2}>{spark.title}</Text>
      <View style={styles.tipRow}>
        <Ionicons name="time-outline" size={14} color={colors.muted} />
        <Text style={styles.tipMeta} numberOfLines={1}>{formatWhen(spark.startsAt)}</Text>
        <Ionicons name="location-outline" size={14} color={colors.muted} />
        <Text style={styles.tipMeta} numberOfLines={1}>{distanceLabel(spark.distanceM)}</Text>
      </View>
      <View style={styles.tipRow}>
        <View style={styles.tipChip}>
          <Text style={styles.tipChipText} numberOfLines={1}>{own ? 'Yours' : category}</Text>
        </View>
        <Ionicons name="people-outline" size={14} color={colors.muted} />
        <Text style={styles.tipMeta} numberOfLines={1}>{`${left} of ${spark.capacity} left`}</Text>
      </View>
      <View style={styles.tipBtn}>
        <Text style={styles.tipBtnText}>View</Text>
      </View>
    </Pressable>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  topBar: { position: 'absolute', top: 56, left: space.lg, right: 72, gap: space.sm },
  chipRow: { gap: space.sm, paddingRight: space.sm },
  chip: { height: 34, paddingHorizontal: 12, borderRadius: radius.pill, backgroundColor: colors.surface, justifyContent: 'center' },
  chipOn: { backgroundColor: colors.primary },
  chipText: { fontSize: 13, fontWeight: '700', color: colors.muted },
  chipTextOn: { color: colors.onPrimary },
  radiusPill: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: space.sm, height: 36, paddingHorizontal: 6, borderRadius: radius.pill, backgroundColor: colors.surface },
  stepBtn: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  radiusText: { minWidth: 56, textAlign: 'center', fontSize: 13, fontWeight: '700', color: colors.ink },
  close: { position: 'absolute', top: 56, right: space.lg, width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  searchArea: { position: 'absolute', top: 150, alignSelf: 'center', height: 40, minWidth: 170, paddingHorizontal: space.lg, borderRadius: radius.pill, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  searchAreaText: { color: colors.onPrimary, fontSize: 14, fontWeight: '700' },
  errorPill: { position: 'absolute', top: 196, alignSelf: 'center', paddingHorizontal: space.lg, paddingVertical: space.sm, borderRadius: radius.pill, backgroundColor: colors.surface },
  errorText: { fontSize: 13, color: colors.danger },
  recenter: { position: 'absolute', right: space.lg, bottom: 136, width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  pin: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.primary, borderWidth: 2, borderColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  pinOwn: { backgroundColor: colors.ink },
  pinOn: { width: 46, height: 46, borderRadius: 23 },
  cluster: { minWidth: 40, height: 40, paddingHorizontal: 10, borderRadius: 20, borderWidth: 2, borderColor: colors.primary, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  clusterText: { fontSize: 15, fontWeight: '800', color: colors.primary },
  tipAnchor: { position: 'absolute', width: TIP_W },
  tip: { width: TIP_W, padding: 16, gap: 10, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  tipClose: { position: 'absolute', top: 8, right: 8, width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, zIndex: 1 },
  tipTitle: { fontSize: 17, fontWeight: '800', color: colors.ink, letterSpacing: -0.3, lineHeight: 22, paddingRight: 26 },
  tipRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tipMeta: { fontSize: 13, color: colors.muted, flexShrink: 1 },
  tipChip: { paddingHorizontal: 8, height: 22, borderRadius: radius.pill, backgroundColor: `${colors.primary}1A`, justifyContent: 'center', marginRight: 4 },
  tipChipText: { fontSize: 12, fontWeight: '700', color: colors.primary },
  tipBtn: { height: 40, borderRadius: radius.pill, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  tipBtnText: { color: colors.onPrimary, fontWeight: '700', fontSize: 14 },
  empty: { position: 'absolute', left: space.lg, right: space.lg, bottom: 40, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface, alignItems: 'center' },
  emptyText: { fontSize: 14, color: colors.muted, textAlign: 'center' },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '60%', padding: space.xl, paddingBottom: 36, gap: space.sm, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, backgroundColor: colors.surface },
  sheetTitle: { fontSize: 17, fontWeight: '800', color: colors.ink, marginBottom: space.xs },
  sheetRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.md, backgroundColor: colors.bg, marginBottom: space.sm },
  sheetText: { flex: 1, gap: 2 },
  sheetRowTitle: { fontSize: 16, fontWeight: '700', color: colors.ink },
  sheetRowMeta: { fontSize: 13, color: colors.muted },
}));
