import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Image, KeyboardAvoidingView, Linking, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, TextInput} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { api, ApiError } from '../api';
import { API_URL, CATEGORIES, CATEGORY_LABEL, FALLBACK_LOCATION, type Category } from '../config';
import { CATEGORY_IMAGE } from '../categoryImages';
import { currentPoint, type Point } from '../location';
import type { RootStackParamList } from '../navigation';
import { colors, isDarkMode, radius, space, themedStyles } from '../theme';
import type { SparkSummary } from '../types';
import { distanceLabel, formatWhen } from '../components/SparkCard';
import { SparkArt } from '../components/SparkArt';
import { SurpriseArt } from '../components/SurpriseArt';
import { useNotifications } from '../notifications';
import { setBrowsePlace, useBrowsePlace } from '../areaStore';
import { tripRange, type Trip } from '../trip';
import { setTarget } from '../tour/targets';
import { addSearch, clearSearches, loadFilters, loadSearches, saveFilters } from '../browsePrefs';
import { Toggle } from '../components/Toggle';
import MapView, { Callout, Circle, Marker, PROVIDER_GOOGLE } from 'react-native-maps';

type Sort = 'soonest' | 'nearest' | 'spots';
type Place = { name: string; label: string; lat: number; lng: number };
type When = 'any' | 'now' | 'today' | 'weekend';

export interface Filters {
  when: When;
  radiusKm: 1 | 3 | 5 | 10;
  verifiedOnly: boolean;
  hasSpots: boolean;
  sort: Sort;
}

export const DEFAULT_FILTERS: Filters = { when: 'any', radiusKm: 5, verifiedOnly: false, hasSpots: false, sort: 'soonest' };
const PAGE = 20;
const DAY_MS = 24 * 60 * 60 * 1000; // Sparks can be set up to 24 hours ahead

const WHEN_LABEL: Record<When, string> = { any: 'Any time', now: 'Now', today: 'Today', weekend: 'This weekend' };
const SORT_LABEL: Record<Sort, string> = { soonest: 'Soonest', nearest: 'Nearest', spots: 'Most spots' };
const SORT_OPTIONS: { key: Sort; label: string; hint: string }[] = [
  { key: 'soonest', label: 'Soonest', hint: 'Events starting first' },
  { key: 'nearest', label: 'Nearest', hint: 'Closest Sparks first' },
  { key: 'spots', label: 'Most spots', hint: 'Events with the most available spots' },
];
type ViewKey = 'list' | 'map' | 'swipe';
const VIEW_TABS: { key: ViewKey; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'list', label: 'List', icon: 'list-outline' },
  { key: 'map', label: 'Map', icon: 'map-outline' },
  { key: 'swipe', label: 'Swipe', icon: 'swap-horizontal-outline' },
];

/** Opens a Spark from the list. The navigator passes this up to the stack. */
type BrowseNav = {
  navigate: (...args: [keyof RootStackParamList, object?]) => void;
};

/** Empty category: say there is nothing nearby yet, and offer to start one in that category. */
function EmptyCategory({ category, onStart, onShowAll }: { category: Category | null; onStart: () => void; onShowAll: () => void }) {
  const label = category ? CATEGORY_LABEL[category] : 'Spark';
  return (
    <View style={styles.emptyCard}>
      {category ? <Image source={CATEGORY_IMAGE[category]} style={styles.emptyArt} resizeMode="contain" /> : null}
      <Text style={styles.emptyTitle}>{category ? `No ${label} Sparks nearby` : 'No Sparks nearby yet'}</Text>
      <Text style={styles.emptySub}>
        {category ? `Nobody has started a ${label.toLowerCase()} Spark here yet. Start the first one and people nearby can join.` : 'Start one and people nearby can join.'}
      </Text>
      <Pressable onPress={onStart} accessibilityRole="button" style={({ pressed }) => [styles.emptyPrimary, pressed && styles.pressed]}>
        <Text style={styles.emptyPrimaryText}>{category ? `Start a ${label} Spark` : 'Start a Spark'}</Text>
      </Pressable>
      {category ? (
        <Pressable onPress={onShowAll} accessibilityRole="button" hitSlop={8}>
          <Text style={styles.emptyLink}>Show all categories</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Browse: search, filters, sort, your own Sparks, and the nearby list with empty and error states. */
export function BrowseScreen({ navigation }: { navigation: BrowseNav }) {
  const [point, setPoint] = useState<Point>(FALLBACK_LOCATION);
  const [denied, setDenied] = useState(false);
  const [bannerOpen, setBannerOpen] = useState(true);
  const [category, setCategory] = useState<Category | null>(null);
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [searchFocused, setSearchFocused] = useState(false);
  const [prefsReady, setPrefsReady] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const [view, setView] = useState<ViewKey>('list');
  // Map and Swipe open their own screens; coming back lands on List again.
  useFocusEffect(useCallback(() => setView('list'), []));
  const [pickedName, setPickedName] = useState<string | null>(null);
  const browsePlace = useBrowsePlace();
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [sparks, setSparks] = useState<SparkSummary[] | null>(null);
  // Sparks that start when you are usually free. Only shown when you have set your free times.
  const [freeTime, setFreeTime] = useState<{ id: string; title: string; areaLabel: string; startsAt: string; spotsLeft: number }[]>([]);
  useEffect(() => {
    let alive = true;
    void api<{ items: { id: string; title: string; areaLabel: string; startsAt: string; spotsLeft: number }[] }>(`/me/free-time-sparks?lat=${point.lat}&lng=${point.lng}&radiusM=${filters.radiusKm * 1000}`)
      .then((r) => { if (alive) setFreeTime(r.items); })
      .catch(() => { if (alive) setFreeTime([]); });
    return () => { alive = false; };
  }, [point, filters.radiusKm]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [mine, setMine] = useState<SparkSummary[]>([]);
  const { unread } = useNotifications();
  const requestId = useRef(0);

  // Restore the saved filters and recent searches once, then keep the filters saved as they change.
  useEffect(() => {
    void (async () => {
      setFilters(await loadFilters(DEFAULT_FILTERS));
      setRecentSearches(await loadSearches());
      setPrefsReady(true);
    })();
  }, []);

  useEffect(() => {
    if (prefsReady) void saveFilters(filters);
  }, [filters, prefsReady]);

  // Search updates after the person stops typing for 300 ms.
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => clearTimeout(t);
  }, [query]);

  // The badge counts the sheet's filters only; the category has its own row.
  const activeCount =
    (filters.when !== 'any' ? 1 : 0) +
    (filters.radiusKm !== 5 ? 1 : 0) +
    (filters.verifiedOnly ? 1 : 0) +
    (filters.hasSpots ? 1 : 0);

  /** Loads one page. A new search or filter starts again at the top; scrolling appends the next page. */
  const fetchPage = useCallback(
    async (offset: number) => {
      const id = ++requestId.current;
      const params = new URLSearchParams({
        lat: String(point.lat),
        lng: String(point.lng),
        radiusM: String(filters.radiusKm * 1000),
        sort: filters.sort,
        when: filters.when,
        verifiedOnly: String(filters.verifiedOnly),
        hasSpots: String(filters.hasSpots),
        limit: String(PAGE),
        offset: String(offset),
      });
      if (category) params.set('category', category);
      if (debouncedQuery) params.set('q', debouncedQuery);
      const rows = await api<SparkSummary[]>(`/sparks?${params}`);
      return { id, rows };
    },
    [point, category, debouncedQuery, filters],
  );

  const reload = useCallback(async () => {
    try {
      const { id, rows } = await fetchPage(0);
      if (id !== requestId.current) return;
      setSparks(rows);
      setHasMore(rows.length === PAGE);
      setError('');
    } catch (e) {
      // Keep the last list on screen; the banner offers a retry.
      setError(e instanceof ApiError ? e.message : "Couldn't load Sparks. Check your connection.");
      setSparks((s) => s ?? []);
    }
  }, [fetchPage]);

  const loadMore = useCallback(async () => {
    if (!hasMore || loadingMore || sparks === null) return;
    setLoadingMore(true);
    try {
      const { rows } = await fetchPage(sparks.length);
      setSparks((s) => [...(s ?? []), ...rows]);
      setHasMore(rows.length === PAGE);
    } catch {
      setError("Couldn't load more Sparks.");
    } finally {
      setLoadingMore(false);
    }
  }, [fetchPage, hasMore, loadingMore, sparks]);

  // Location once, then the first page.
  useEffect(() => {
    void (async () => {
      const found = await currentPoint().catch(() => ({ point: FALLBACK_LOCATION, denied: true }));
      setPoint(found.point);
      setDenied(found.denied);
    })();
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  // An area chosen on the Area screen moves Browse to that place.
  useEffect(() => {
    if (!browsePlace) return;
    setPoint({ lat: browsePlace.lat, lng: browsePlace.lng });
    setPickedName(browsePlace.name);
    setDenied(false);
  }, [browsePlace]);

  // Coming back to this tab: pick up Sparks joined or left elsewhere, and my own list.
  const [trip, setTrip] = useState<Trip | null>(null);
  // Once today's surprise has been used, its card is hidden until tomorrow.
  const [surpriseUsed, setSurpriseUsed] = useState(false);
  useFocusEffect(
    useCallback(() => {
      void api<{ used: boolean }>('/me/mystery/today')
        .then((r) => setSurpriseUsed(r.used))
        .catch(() => setSurpriseUsed(false));
    }, []),
  );
  useFocusEffect(
    useCallback(() => {
      void api<{ trip: Trip | null }>('/me/travel')
        .then((r) => setTrip(r.trip))
        .catch(() => setTrip(null));
    }, []),
  );

  useFocusEffect(
    useCallback(() => {
      void reload();
      api<SparkSummary[]>('/sparks/mine')
        .then((rows) => {
          const now = Date.now();
          setMine(rows.filter((s) => new Date(s.startsAt).getTime() <= now + DAY_MS && new Date(s.endsAt).getTime() > now));
        })
        .catch(() => setMine([]));
    }, [reload]),
  );

  async function onRefresh() {
    setRefreshing(true);
    await reload();
    setRefreshing(false);
  }

  function clearFilters() {
    setFilters(DEFAULT_FILTERS);
    setCategory(null);
  }

  const place = pickedName ?? (denied ? 'Bengaluru' : (sparks?.[0]?.areaLabel ?? 'Bengaluru'));
  const [featured, ...rest] = sparks ?? [];
  const filtering = activeCount > 0 || category !== null || debouncedQuery !== '';

  const header = (
    <View>
      <View style={styles.topRow}>
        <Pressable onPress={() => navigation.navigate('AreaPicker', { target: 'browse' })} accessibilityRole="button" accessibilityLabel="Change area" style={styles.locationRow}>
          <View style={styles.logo}>
            <Ionicons name="flash" size={18} color={colors.onPrimary} />
          </View>
          <View>
            <Text style={styles.deliverTo}>{'Near you'}</Text>
            <View style={styles.placeRow}>
              <Text style={styles.place}>{place}</Text>
              <Ionicons name="chevron-down" size={14} color={colors.ink} />
            </View>
          </View>
        </Pressable>
        <Pressable onPress={() => navigation.navigate('Inbox')} accessibilityRole="button" style={styles.bell} accessibilityLabel={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}>
          <Ionicons name="notifications-outline" size={20} color={colors.ink} />
          {unread > 0 && <View style={styles.bellDot} />}
        </Pressable>
      </View>

      <Text style={styles.heading}>
        Find your{'\n'}
        <Text style={styles.accent}>{'next Spark'}</Text>
      </Text>

      {trip && (
        <Pressable
          onPress={() => setBrowsePlace({ name: trip.label, label: trip.label, lat: trip.lat, lng: trip.lng })}
          accessibilityRole="button"
          accessibilityLabel={`Browse ${trip.label} for your trip`}
          style={styles.tripBanner}
        >
          <Ionicons name="airplane-outline" size={18} color={colors.primary} />
          <View style={styles.tripText}>
            <Text style={styles.tripTitle}>Trip to {trip.label}</Text>
            <Text style={styles.tripMeta}>{tripRange(trip.from, trip.until)} · Browse there</Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={colors.muted} />
        </Pressable>
      )}

      <View ref={(v) => setTarget('search', v)} style={styles.search}>
        <Ionicons name="search" size={18} color={colors.muted} />
        <TextInput
          style={styles.searchInput}
          value={query}
          onChangeText={setQuery}
          placeholder={'Search Sparks, places, people'}
          placeholderTextColor={colors.faint}
          returnKeyType="search"
          onFocus={() => {
            setSearchFocused(true);
          }}
          onBlur={() => {
            setSearchFocused(false);
          }}
          onSubmitEditing={() => {
            const q = query.trim();
            if (q.length >= 2) void addSearch(q).then(setRecentSearches);
          }}
          accessibilityLabel="Search Sparks"
        />
        <Pressable onPress={() => setSheetOpen(true)} accessibilityRole="button" accessibilityLabel="Filters" style={styles.filterBtn}>
          <Ionicons name="options-outline" size={18} color={colors.ink} />
          {activeCount > 0 && <View style={styles.filterCount}><Text style={styles.filterCountText}>{activeCount}</Text></View>}
        </Pressable>
      </View>

      {searchFocused && query.trim() === '' && recentSearches.length > 0 && (
        <View style={styles.recentBox}>
          <View style={styles.recentHead}>
            <Text style={styles.recentLabel}>Recent searches</Text>
            <Pressable onPress={() => void clearSearches().then(() => setRecentSearches([]))} accessibilityRole="button" hitSlop={8}>
              <Text style={styles.recentClear}>Clear</Text>
            </Pressable>
          </View>
          {recentSearches.map((r) => (
            <Pressable key={r} onPress={() => setQuery(r)} accessibilityRole="button" style={styles.recentRow}>
              <Ionicons name="time-outline" size={16} color={colors.muted} />
              <Text style={styles.recentText}>{r}</Text>
            </Pressable>
          ))}
        </View>
      )}

      <View ref={(v) => setTarget('categories', v)} style={styles.catGrid}>
        {[null, ...CATEGORIES].map((item) => {
          const active = item === category;
          const label = item ? CATEGORY_LABEL[item] : 'All';
          return (
            <Pressable key={item ?? 'all'} onPress={() => setCategory(item)} accessibilityRole="button" accessibilityState={{ selected: active }} accessibilityLabel={label} style={styles.catItem}>
              <View style={[styles.catCircle, active && styles.catCircleOn]}>
                {item ? <Image source={CATEGORY_IMAGE[item]} style={styles.catImage} resizeMode="contain" /> : <Ionicons name="grid-outline" size={22} color={colors.ink} />}
              </View>
              <Text style={[styles.catLabel, active && styles.catLabelOn]} numberOfLines={1}>{active ? label : " "}</Text>
            </Pressable>
          );
        })}
      </View>


      {denied && bannerOpen && (
        <View style={styles.notice}>
          <View style={styles.noticeText}>
            <Text style={styles.noticeTitle}>Turn on location to see Sparks near you</Text>
            <Text style={styles.noticeSub}>Showing Sparks in the default area for now.</Text>
          </View>
          <Pressable onPress={() => void Linking.openSettings()} accessibilityRole="button" style={styles.noticeBtn}>
            <Text style={styles.noticeBtnText}>Turn on</Text>
          </Pressable>
          <Pressable onPress={() => setBannerOpen(false)} accessibilityRole="button" accessibilityLabel="Dismiss" hitSlop={8}>
            <Ionicons name="close" size={18} color={colors.muted} />
          </Pressable>
        </View>
      )}

      {mine.length > 0 && (
        <>
          <View style={styles.sectionRow}>
            <Text style={styles.sectionTitle}>{'Your Sparks'}</Text>
            <Pressable onPress={() => navigation.navigate('MySparks')} accessibilityRole="button" accessibilityLabel={`See all ${mine.length} Sparks`} hitSlop={10}>
              <Text style={styles.seeAll}>See all{mine.length > 1 ? ` (${mine.length})` : ''}</Text>
            </Pressable>
          </View>
          <CompactRow spark={mine[0]} onPress={() => navigation.navigate('Spark', { id: mine[0].id, title: mine[0].title })} />
        </>
      )}

      {!debouncedQuery && !surpriseUsed && (
        <Pressable onPress={() => navigation.navigate('Mystery')} accessibilityRole="button" accessibilityLabel="Surprise me with a Spark" style={styles.surprise}>
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            <SurpriseArt />
          </View>
          <View style={styles.surpriseText}>
            <Text style={styles.surpriseKicker}>FOR YOU · TODAY</Text>
            <Text style={styles.surpriseTitle}>Not sure what to do?</Text>
            <Text style={styles.surpriseSub}>Let us pick one Spark for you.</Text>
          </View>
          <View style={styles.surpriseBtn}>
            <Text style={styles.surpriseBtnText}>Surprise me</Text>
          </View>
        </Pressable>
      )}

      {freeTime.length > 0 && !debouncedQuery && (
        <View style={styles.freeBlock}>
          <Text style={styles.sectionTitle}>Fits your free time</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.freeRow}>
            {freeTime.map((f) => (
              <Pressable key={f.id} onPress={() => navigation.navigate('Spark', { id: f.id, title: f.title })} accessibilityRole="button" style={styles.freeCard}>
                <Text style={styles.freeTitle} numberOfLines={1}>{f.title}</Text>
                <Text style={styles.freeMeta} numberOfLines={1}>{formatWhen(f.startsAt)}</Text>
                <Text style={styles.freeMeta} numberOfLines={1}>{f.areaLabel} · {f.spotsLeft} left</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}

      <View style={styles.sectionRow}>
        <Text ref={(v) => setTarget('sparks', v)} style={styles.sectionTitle}>{debouncedQuery ? 'Results' : 'Starting soon'}</Text>
        <View style={styles.sectionRight}>
          <Pressable onPress={() => setSortOpen(true)} accessibilityRole="button" accessibilityLabel={`Sort by ${SORT_LABEL[filters.sort]}`} hitSlop={8} style={styles.sortBtn}>
            <Ionicons name="swap-vertical-outline" size={14} color={colors.primary} />
            <Text style={styles.sortBtnText}>{SORT_LABEL[filters.sort]}</Text>
            <Ionicons name="chevron-down" size={14} color={colors.primary} />
          </Pressable>
          <Pressable onPress={() => navigation.navigate('AllSparks', point)} accessibilityRole="button" accessibilityLabel="See all Sparks" hitSlop={10}>
            <Text style={styles.seeAll}>{'See all'}</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.viewSwitch} accessibilityRole="tablist">
        {VIEW_TABS.map((t) => {
          const on = view === t.key;
          return (
            <Pressable
              key={t.key}
              onPress={() => {
                if (t.key === 'list') return setView('list');
                setView(t.key);
                if (t.key === 'map') navigation.navigate('BrowseMap', { lat: point.lat, lng: point.lng, radiusKm: filters.radiusKm, sparks: sparks ?? [], mineIds: mine.map((m) => m.id) });
                else navigation.navigate('SwipeSparks');
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={t.label}
              style={[styles.viewTab, on && styles.viewTabOn]}
            >
              <Ionicons name={t.icon} size={18} color={on ? colors.primary : colors.muted} />
              <Text style={[styles.viewTabLabel, on && styles.viewTabLabelOn]}>{t.label}</Text>
            </Pressable>
          );
        })}
      </View>

      {error !== '' && (
        <Pressable onPress={() => void reload()} accessibilityRole="button" style={styles.errorBox}>
          <Text style={styles.errorText}>{error} Tap to retry.</Text>
        </Pressable>
      )}
      {sparks === null && error === '' && <ActivityIndicator color={colors.primary} style={styles.loader} />}
      {featured && !debouncedQuery && (
        <FeaturedCard spark={featured} onPress={() => navigation.navigate('Spark', { id: featured.id, title: featured.title })} />
      )}
    </View>
  );

  const listRows = debouncedQuery ? sparks ?? [] : rest;

  return (
    <View style={styles.screen}>
      {/* The soft mint glow behind the top-left header, as in the approved design */}
      <LinearGradient
        pointerEvents="none"
        colors={isDarkMode() ? ['rgba(43,176,138,0.35)', 'rgba(43,176,138,0.12)', 'rgba(43,176,138,0)'] : ['rgba(205,239,224,0.95)', 'rgba(205,239,224,0.5)', 'rgba(205,239,224,0)']}
        start={{ x: 0.2, y: 0.2 }}
        end={{ x: 1, y: 1 }}
        style={styles.glow}
      />
      <FlatList
        data={sparks === null ? [] : listRows}
        keyExtractor={(s) => s.id}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
        ListHeaderComponent={header}
        renderItem={({ item }) => <FeaturedCard spark={item} onPress={() => navigation.navigate('Spark', { id: item.id, title: item.title })} />}
        onEndReached={() => void loadMore()}
        onEndReachedThreshold={0.4}
        ListFooterComponent={loadingMore ? <ActivityIndicator color={colors.primary} style={styles.loader} /> : undefined}
        ListEmptyComponent={
          sparks !== null && (sparks.length === 0 || (debouncedQuery && listRows.length === 0)) && error === '' ? (
            activeCount > 0 || debouncedQuery !== '' ? (
              <View style={styles.empty}>
                <Text style={styles.emptyTitle}>No Sparks match</Text>
                <Text style={styles.emptySub}>Try a wider distance or a different day.</Text>
                <Pressable onPress={clearFilters} accessibilityRole="button" style={styles.emptyBtn}>
                  <Text style={styles.emptyBtnText}>Clear filters</Text>
                </Pressable>
              </View>
            ) : (
              <EmptyCategory
                category={category}
                onStart={() => navigation.navigate('Create', { category: category ?? undefined })}
                onShowAll={() => setCategory(null)}
              />
            )
          ) : undefined
        }
      />

      <FilterSheet
        visible={sheetOpen}
        filters={filters}
        onChange={setFilters}
        onClose={() => setSheetOpen(false)}
        onReset={clearFilters}
      />

      <Modal visible={sortOpen} transparent animationType="fade" onRequestClose={() => setSortOpen(false)}>
        <Pressable style={styles.sortBackdrop} onPress={() => setSortOpen(false)} accessibilityLabel="Close sort options" />
        <View style={styles.sortSheet}>
          <Text style={styles.sortSheetTitle}>Sort by</Text>
          {SORT_OPTIONS.map((o) => {
            const on = filters.sort === o.key;
            return (
              <Pressable
                key={o.key}
                onPress={() => {
                  setFilters((f) => ({ ...f, sort: o.key }));
                  setSortOpen(false);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                style={[styles.sortOption, on && styles.sortOptionOn]}
              >
                <View style={styles.sortOptionText}>
                  <Text style={styles.sortOptionTitle}>{o.label}</Text>
                  <Text style={styles.sortOptionHint}>{o.hint}</Text>
                </View>
                {on && <Ionicons name="checkmark-circle" size={22} color={colors.primary} />}
              </Pressable>
            );
          })}
        </View>
      </Modal>

    </View>
  );
}

/** Filter sheet: when, distance, verified hosts, spots. Changes apply straight away. Category stays in the chip row. */
export function FilterSheet({
  visible,
  filters,
  onChange,
  onClose,
  onReset,
}: {
  visible: boolean;
  filters: Filters;
  onChange: (f: Filters) => void;
  onClose: () => void;
  onReset: () => void;
}) {
  const set = (patch: Partial<Filters>) => onChange({ ...filters, ...patch });
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close filters" />
      <View style={styles.sheet}>
        <View style={styles.grabber} />
        <View style={styles.sheetHead}>
          <Pressable onPress={onReset} accessibilityRole="button" accessibilityLabel="Reset filters" style={({ pressed }) => [styles.resetBtn, pressed && styles.pressed]}>
            <Text style={styles.resetText}>Reset</Text>
          </Pressable>
          <Text style={styles.sheetTitle}>Filters</Text>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Done" style={({ pressed }) => [styles.doneBtn, pressed && styles.pressed]}>
            <Text style={styles.doneText}>Done</Text>
          </Pressable>
        </View>

        <View style={styles.group}>
          <Text style={styles.groupLabel}>When</Text>
          <View style={styles.wrapRow}>
            {(Object.keys(WHEN_LABEL) as When[]).map((w) => (
              <Choice key={w} label={WHEN_LABEL[w]} on={filters.when === w} onPress={() => set({ when: w })} />
            ))}
          </View>
        </View>

        <View style={styles.divider} />

        <View style={styles.group}>
          <Text style={styles.groupLabel}>Distance</Text>
          <View style={styles.wrapRow}>
            {([1, 3, 5, 10] as const).map((km) => (
              <Choice key={km} label={`${km} km`} on={filters.radiusKm === km} onPress={() => set({ radiusKm: km })} />
            ))}
          </View>
        </View>

        <View style={styles.divider} />

        <View style={styles.switchRow}>
          <View style={styles.switchText}>
            <Text style={styles.switchTitle}>Only verified hosts</Text>
            <Text style={styles.switchSub}>Hosts who have confirmed their phone</Text>
          </View>
          <Toggle value={filters.verifiedOnly} onChange={(v) => set({ verifiedOnly: v })} label="Only verified hosts" />
        </View>

        <View style={styles.divider} />

        <View style={styles.switchRow}>
          <View style={styles.switchText}>
            <Text style={styles.switchTitle}>Spots available</Text>
            <Text style={styles.switchSub}>Hide Sparks that are full</Text>
          </View>
          <Toggle value={filters.hasSpots} onChange={(v) => set({ hasSpots: v })} label="Spots available" />
        </View>
      </View>
    </Modal>
  );
}

/** A pill: white when not chosen, the app's green when chosen. */
function Choice({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} style={[styles.choice, on && styles.choiceOn]}>
      <Text style={[styles.choiceText, on && styles.choiceTextOn]}>{label}</Text>
    </Pressable>
  );
}

/** The next Spark, shown large with its art, time, place and who is going. */
/** A Spark card, as on Browse: the illustrated header, the time, the title, the place and who is going. */
export function FeaturedCard({ spark, onPress }: { spark: SparkSummary; onPress: () => void }) {
  const category = spark.category as Category;
  const left = Math.max(0, spark.capacity - spark.joinedCount);
  const going = Math.min(3, spark.joinedCount);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${spark.title}, ${left} spots left`} style={({ pressed }) => [styles.featured, pressed && styles.pressed]}>
      <View style={styles.featuredArt}>
        {!spark.hasCover && <SparkArt category={category} />}
        {spark.hasCover ? (
          <Image source={{ uri: `${API_URL}/sparks/${spark.id}/cover` }} style={styles.featuredCover} resizeMode="cover" />
        ) : (
          <Image source={CATEGORY_IMAGE[category]} style={styles.featuredImage} resizeMode="contain" />
        )}
        <View style={styles.timeBadge}>
          <View style={styles.liveDot} />
          <Text style={styles.timeBadgeText}>{formatWhen(spark.startsAt)}</Text>
        </View>
      </View>
      <View style={styles.featuredBody}>
        <View style={styles.titleRow}>
          <Text style={[styles.featuredTitle, styles.titleText]} numberOfLines={1}>
            {spark.title}
          </Text>
          <Text style={[styles.spotsPill, styles.spotsPlace]}>{spotsTag(spark)}</Text>
        </View>
        <View style={styles.footRow}>
          <View style={styles.metaRow}>
            <Ionicons name="location-outline" size={14} color={colors.muted} />
            <Text style={styles.meta} numberOfLines={1}>
              {spark.areaLabel}{typeof spark.distanceM === "number" ? ` · ${distanceLabel(spark.distanceM)}` : ""}
            </Text>
          </View>
          <View style={styles.avatars}>
            {Array.from({ length: going }).map((_, i) => (
              <View key={i} style={[styles.avatar, { marginLeft: i === 0 ? 0 : -8, backgroundColor: AVATAR_TINTS[i % AVATAR_TINTS.length] }]}>
                <Text style={styles.avatarInitial}>{(spark.goingNames?.[i] ?? '?').slice(0, 1).toUpperCase()}</Text>
              </View>
            ))}
            {spark.joinedCount > going && <Text style={styles.moreCount}>+{spark.joinedCount - going}</Text>}
          </View>
        </View>
      </View>
    </Pressable>
  );
}

/** "Full" at zero spots, "Almost full" at one, otherwise the count. */
export function spotsTag(spark: Pick<SparkSummary, 'capacity' | 'joinedCount'>): string {
  const left = Math.max(0, spark.capacity - spark.joinedCount);
  if (left === 0) return 'Full';
  if (left === 1) return 'Almost full';
  return `${left} spots`;
}

const AVATAR_TINTS = ['#CDEBDD', '#F9D9C4', '#DCE6F7'];

/** The rest of the Sparks, as compact rows. */
function CompactRow({ spark, onPress }: { spark: SparkSummary; onPress: () => void }) {
  const category = spark.category as Category;
  const tag = spotsTag(spark);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${spark.title}, ${formatWhen(spark.startsAt)}, ${tag}`} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <View style={styles.rowTile}>
        <Image source={CATEGORY_IMAGE[category]} style={styles.rowImage} resizeMode="contain" />
      </View>
      <View style={styles.rowBody}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {spark.title}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {spark.areaLabel}{typeof spark.distanceM === "number" ? ` · ${distanceLabel(spark.distanceM)}` : ""}
        </Text>
      </View>
      <View style={styles.rowSide}>
        <View style={styles.rowTime}>
          <Text style={styles.rowTimeText}>{formatWhen(spark.startsAt)}</Text>
        </View>
        <Text style={[styles.rowTag, tag === 'Full' && styles.rowTagFull]}>{tag}</Text>
      </View>
    </Pressable>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  glow: { position: 'absolute', top: -140, left: -110, width: 380, height: 380, borderRadius: 190 },
  content: { paddingTop: 60, paddingHorizontal: space.xl, paddingBottom: 130, gap: 12 },
  sectionRight: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  fullMap: { flex: 1, backgroundColor: colors.bg },
  calloutCard: { width: 220, padding: 10, gap: 4 },
  calloutTitle: { fontSize: 15, fontWeight: '800', color: colors.ink },
  calloutMeta: { fontSize: 13, color: colors.muted },
  calloutBtn: { marginTop: 6, backgroundColor: colors.primary, borderRadius: radius.pill, paddingVertical: 8, alignItems: 'center' },
  calloutBtnText: { color: colors.onPrimary, fontWeight: '700', fontSize: 14 },
  mapClose: { position: 'absolute', top: 56, right: space.lg, width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  locationRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logo: { width: 38, height: 38, borderRadius: 12, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  deliverTo: { fontSize: 12, fontWeight: '600', color: colors.muted },
  placeRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  place: { fontSize: 16, fontWeight: '700', color: colors.ink },
  bell: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  bellDot: { position: 'absolute', top: 10, right: 11, width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent, borderWidth: 2, borderColor: colors.surface },
  surprise: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: '#0E8C6A', borderRadius: radius.xl, padding: space.lg, marginBottom: space.md, overflow: 'hidden' },
  surpriseText: { flex: 1, gap: 2 },
  surpriseKicker: { fontSize: 11, fontWeight: '800', color: '#CFF5E4', letterSpacing: 0.4 },
  surpriseTitle: { fontSize: 18, fontWeight: '800', color: '#FFFFFF' },
  surpriseSub: { fontSize: 13, color: 'rgba(255,255,255,0.9)' },
  surpriseBtn: { height: 40, paddingHorizontal: space.md, borderRadius: radius.pill, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  surpriseBtnText: { fontSize: 14, fontWeight: '800', color: '#0E8C6A' },
  freeBlock: { gap: space.sm, marginBottom: space.md },
  freeRow: { gap: space.sm, paddingRight: space.xl },
  freeCard: { width: 190, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.surface, gap: 4 },
  freeTitle: { fontSize: 15, fontWeight: '800', color: colors.ink },
  freeMeta: { fontSize: 12, color: colors.muted },
  tripBanner: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.primarySoft, marginBottom: space.md },
  tripText: { flex: 1 },
  tripTitle: { fontSize: 15, fontWeight: '700', color: colors.ink },
  tripMeta: { fontSize: 13, color: colors.muted, marginTop: 2 },
  heading: { fontSize: 32, fontWeight: '800', letterSpacing: -1, lineHeight: 36, color: colors.ink, marginTop: 14 },
  accent: { color: colors.primary },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.surface, borderRadius: 20, height: 52, paddingLeft: 16, paddingRight: 6, marginTop: 6 },
  searchInput: { flex: 1, fontSize: 16, fontWeight: '400', letterSpacing: 0, color: colors.ink, height: 52, paddingVertical: 0 },
  filterBtn: { width: 40, height: 40, borderRadius: 14, backgroundColor: colors.chip, alignItems: 'center', justifyContent: 'center' },
  filterCount: { position: 'absolute', top: -4, right: -4, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  filterCountText: { color: colors.onPrimary, fontSize: 10, fontWeight: '800' },
  chipList: { flexGrow: 0, marginHorizontal: -space.xl, marginTop: space.lg },
  chips: { paddingHorizontal: space.xl, gap: space.sm, paddingVertical: 4 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 8, paddingRight: 14, height: 40, borderRadius: radius.pill, backgroundColor: colors.surface },
  chipOn: { backgroundColor: colors.primary },
  recentBox: { backgroundColor: colors.surface, borderRadius: 20, paddingHorizontal: space.lg, paddingVertical: space.sm, marginTop: space.sm },
  recentHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6 },
  recentLabel: { fontSize: 12, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  recentClear: { fontSize: 13, fontWeight: '700', color: colors.primary },
  recentRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  recentText: { fontSize: 15, color: colors.ink },
  catGrid: { flexDirection: 'row', justifyContent: 'space-between', marginTop: space.md },
  catItem: { width: 50, alignItems: 'center', gap: 4 },
  catCircle: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 2.5, borderColor: 'transparent' },
  catCircleOn: { borderColor: colors.primary },
  catImage: { width: 26, height: 26 },
  catLabel: { fontSize: 10, fontWeight: '700', color: colors.primary, textAlign: 'center', height: 14, width: 50 },
  catLabelOn: { color: colors.primary },
  chipImage: { width: 26, height: 26 },
  chipText: { fontSize: 14, fontWeight: '600', color: colors.inkSoft },
  chipTextOn: { color: colors.onPrimary },
  activeBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.primarySoft, borderRadius: radius.md, paddingHorizontal: space.lg, height: 40 },
  activeText: { fontSize: 13, fontWeight: '700', color: colors.primary },
  clear: { fontSize: 13, fontWeight: '700', color: colors.ink },
  notice: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.md, marginBottom: space.md },
  noticeText: { flex: 1, gap: 2 },
  noticeTitle: { fontSize: 14, fontWeight: '700', color: colors.ink },
  noticeSub: { fontSize: 12, color: colors.muted },
  noticeBtn: { height: 32, paddingHorizontal: space.md, borderRadius: radius.pill, backgroundColor: colors.primary, justifyContent: 'center' },
  noticeBtnText: { color: colors.onPrimary, fontSize: 12, fontWeight: '700' },
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 },
  sectionTitle: { fontSize: 19, fontWeight: '800', letterSpacing: -0.4, color: colors.ink },
  sectionHint: { fontSize: 12, color: colors.muted, fontWeight: '600' },
  seeAll: { fontSize: 13, fontWeight: '600', color: colors.primary },
  viewSwitch: { flexDirection: 'row', marginTop: space.md, padding: 4, borderRadius: radius.pill, backgroundColor: colors.surface },
  viewTab: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 36, borderRadius: radius.pill },
  viewTabOn: { backgroundColor: colors.primarySoft },
  viewTabLabel: { fontSize: 14, fontWeight: '700', color: colors.muted },
  viewTabLabelOn: { color: colors.primary },
  sortBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 30, paddingHorizontal: 10, borderRadius: radius.pill, backgroundColor: colors.primarySoft },
  sortBtnText: { fontSize: 13, fontWeight: '700', color: colors.primary },
  sortBackdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.35)' },
  sortSheet: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: space.xl, paddingBottom: 36, gap: space.sm, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, backgroundColor: colors.surface },
  sortSheetTitle: { fontSize: 17, fontWeight: '800', color: colors.ink, marginBottom: space.xs },
  sortOption: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.md, backgroundColor: colors.bg },
  sortOptionOn: { backgroundColor: colors.primarySoft },
  sortOptionText: { flex: 1, gap: 2 },
  sortOptionTitle: { fontSize: 16, fontWeight: '700', color: colors.ink },
  sortOptionHint: { fontSize: 13, color: colors.muted },
  modeRow: { flexDirection: 'row', gap: space.sm, marginTop: space.md },
  modePill: { height: 32, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: colors.surface, justifyContent: 'center' },
  modePillOn: { backgroundColor: colors.ink },
  modeText: { fontSize: 13, fontWeight: '700', color: colors.muted },
  modeTextOn: { color: colors.onPrimary },
  loader: { marginVertical: 30 },
  errorBox: { padding: space.lg, borderRadius: radius.md, backgroundColor: '#FBE9E7' },
  errorText: { fontSize: 13, fontWeight: '600', color: colors.danger },
  featured: { backgroundColor: colors.surface, borderRadius: 28, padding: 10, marginTop: 8, shadowColor: colors.dark, shadowOpacity: 0.12, shadowRadius: 20, shadowOffset: { width: 0, height: 12 }, elevation: 3 },
  featuredArt: { height: 70, borderRadius: 20, backgroundColor: colors.primarySoft, alignItems: 'flex-end', justifyContent: 'center', paddingRight: space.lg, overflow: 'hidden' },
  featuredCover: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 },
  featuredImage: { width: 46, height: 46 },
  timeBadge: { position: 'absolute', top: 12, left: 12, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: isDarkMode() ? 'rgba(14,23,20,0.92)' : 'rgba(255,255,255,0.92)', borderRadius: radius.pill, paddingHorizontal: 11, paddingVertical: 6 },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.primary },
  timeBadgeText: { fontSize: 12, fontWeight: '700', color: colors.ink },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  spotsPlace: { marginLeft: 'auto' },
  titleText: { flexShrink: 1, maxWidth: '62%' },
  featuredBody: { padding: 10, paddingBottom: 6, gap: 2 },
  featuredTitle: { fontSize: 17, fontWeight: '700', letterSpacing: -0.3, color: colors.ink },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  meta: { fontSize: 14, color: colors.muted },
  footRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 },
  avatars: { flexDirection: 'row', alignItems: 'center' },
  avatarInitial: { fontSize: 12, fontWeight: '800', color: colors.ink },
  avatar: { width: 30, height: 30, borderRadius: 15, borderWidth: 2.5, borderColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  moreCount: { marginLeft: 8, fontSize: 12, fontWeight: '700', color: colors.inkSoft },
  spotsPill: { fontSize: 13, fontWeight: '700', color: colors.ink, backgroundColor: colors.chip, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 12, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: colors.surface, borderRadius: 24, padding: 12, marginTop: 4 },
  rowTile: { width: 58, height: 58, borderRadius: 18, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  rowImage: { width: 40, height: 40 },
  rowBody: { flex: 1, minWidth: 0, gap: 3 },
  rowTitle: { fontSize: 16, fontWeight: '700', color: colors.ink },
  rowSide: { alignItems: 'flex-end', gap: 4 },
  rowTime: { backgroundColor: colors.accentSoft, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 5 },
  rowTimeText: { fontSize: 12, fontWeight: '700', color: '#B4480F' },
  rowTag: { fontSize: 12, fontWeight: '700', color: colors.muted },
  rowTagFull: { color: colors.danger },
  pressed: { transform: [{ scale: 0.98 }] },
  empty: { alignItems: 'center', gap: space.sm, paddingTop: 30 },
  emptyCard: { alignItems: 'center', gap: space.sm, backgroundColor: colors.surface, borderRadius: 26, padding: space.xl, marginTop: space.lg },
  emptyArt: { width: 96, height: 96, marginBottom: space.xs },
  emptyPrimary: { marginTop: space.sm, height: 50, alignSelf: 'stretch', borderRadius: 18, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  emptyPrimaryText: { color: colors.onPrimary, fontSize: 16, fontWeight: '700' },
  emptyLink: { color: colors.primary, fontSize: 14, fontWeight: '700', paddingVertical: 6 },
  emptyTitle: { fontSize: 17, fontWeight: '700', color: colors.ink },
  emptySub: { fontSize: 14, color: colors.muted, textAlign: 'center' },
  emptyBtn: { marginTop: space.sm, height: 40, paddingHorizontal: space.xl, borderRadius: radius.pill, backgroundColor: colors.dark, justifyContent: 'center' },
  emptyBtnText: { color: colors.onPrimary, fontWeight: '700', fontSize: 14 },
  backdrop: { flex: 1, backgroundColor: 'rgba(14,23,20,0.35)' },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: space.xl, paddingTop: space.sm, paddingBottom: 40 },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.chip, marginBottom: space.sm },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.lg },
  sheetTitle: { fontSize: 17, fontWeight: '800', color: colors.ink },
  done: { fontSize: 14, fontWeight: '700', color: colors.primary },
  groupLabel: { fontSize: 12, fontWeight: '700', letterSpacing: 0.5, color: colors.muted, textTransform: 'uppercase' },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.sm },
  group: { gap: 0 },
  resetBtn: { height: 36, paddingHorizontal: space.lg, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.surface, justifyContent: 'center' },
  resetText: { fontSize: 14, fontWeight: '600', color: colors.inkSoft },
  doneBtn: { height: 36, paddingHorizontal: space.xl, borderRadius: radius.pill, backgroundColor: colors.primary, justifyContent: 'center' },
  doneText: { fontSize: 14, fontWeight: '700', color: colors.onPrimary },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginVertical: space.sm },
  choice: { paddingHorizontal: space.lg, height: 38, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, justifyContent: 'center' },
  choiceOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  choiceText: { fontSize: 14, fontWeight: '600', color: colors.inkSoft },
  choiceTextOn: { color: colors.onPrimary },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: space.md },
  switchText: { flex: 1, paddingRight: space.md, gap: 2 },
  switchTitle: { fontSize: 15, fontWeight: '700', color: colors.ink },
  switchSub: { fontSize: 12, color: colors.muted },
  modalWrap: { flex: 1, justifyContent: 'flex-end' },
  searchField: { fontSize: 16, color: colors.ink, backgroundColor: colors.bg, borderRadius: radius.md, paddingHorizontal: space.lg, paddingVertical: 12 },
  areaList: { maxHeight: 240 },
  areaRow: { paddingVertical: 12, gap: 2 },
  areaDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  areaName: { fontSize: 16, fontWeight: '600', color: colors.ink },
  areaLabel: { fontSize: 13, color: colors.muted },
  areaNote: { fontSize: 13, color: colors.muted, paddingVertical: 12 },
}));
