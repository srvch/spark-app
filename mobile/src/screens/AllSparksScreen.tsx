import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View, TextInput} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api, ApiError } from '../api';
import { loadFilters, saveFilters } from '../browsePrefs';
import type { RootStackParamList } from '../navigation';
import { colors, radius, space, themedStyles } from '../theme';
import type { SparkSummary } from '../types';
import { SparkCard } from '../components/SparkCard';
import { ScreenHeader } from '../components/ScreenHeader';
import { DEFAULT_FILTERS, FeaturedCard, FilterSheet, type Filters } from './BrowseScreen';

/**
 * Every Spark near you, opened from "See all" on Browse. Type to narrow by name, place or category,
 * and use the same filter sheet as Browse (they share the saved filters).
 */
export function AllSparksScreen({
  route,
  navigation,
}: {
  route: { params: RootStackParamList['AllSparks'] };
  navigation: { navigate: (...args: ['Spark', RootStackParamList['Spark']]) => void };
}) {
  const [sparks, setSparks] = useState<SparkSummary[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [searchText, setSearchText] = useState('');
  const requestId = useRef(0);
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [prefsReady, setPrefsReady] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);

  // Restore the saved filters once, then keep them saved as they change.
  useEffect(() => {
    void loadFilters(DEFAULT_FILTERS).then((saved) => {
      setFilters(saved);
      setPrefsReady(true);
    });
  }, []);

  useEffect(() => {
    if (prefsReady) void saveFilters(filters);
  }, [filters, prefsReady]);

  // The search waits a moment after the last keystroke, then asks the server (which searches every Spark nearby).
  useEffect(() => {
    const t = setTimeout(() => setSearchText(query.trim()), 300);
    return () => clearTimeout(t);
  }, [query]);

  /** Loads one page. A new search or filter starts again at the top; scrolling appends the next page. */
  async function loadPage(reset: boolean) {
    const id = ++requestId.current;
    const offset = reset ? 0 : sparks?.length ?? 0;
    if (!reset) setLoadingMore(true);
    const p = route.params;
    const params = new URLSearchParams({
      lat: String(p.lat),
      lng: String(p.lng),
      radiusM: String(filters.radiusKm * 1000),
      sort: filters.sort,
      when: filters.when,
      verifiedOnly: String(filters.verifiedOnly),
      hasSpots: String(filters.hasSpots),
      limit: String(PAGE),
      offset: String(offset),
    });
    if (searchText) params.set('q', searchText);
    try {
      const page = await api<SparkSummary[]>(`/sparks?${params}`);
      if (id !== requestId.current) return; // a newer request has taken over
      setSparks((prev) => (reset ? page : [...(prev ?? []), ...page]));
      setHasMore(page.length === PAGE);
      setError('');
    } catch (e) {
      if (id === requestId.current) setError(e instanceof ApiError ? e.message : 'Could not load Sparks');
    } finally {
      if (id === requestId.current) setLoadingMore(false);
    }
  }

  // Start again at the top whenever the place, the filters or the search change.
  useEffect(() => {
    void loadPage(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.params, filters, searchText]);

  // Same badge rule as Browse: the sheet's filters only.
  const activeCount =
    (filters.when !== 'any' ? 1 : 0) + (filters.radiusKm !== 5 ? 1 : 0) + (filters.verifiedOnly ? 1 : 0) + (filters.hasSpots ? 1 : 0);

  if (sparks === null && error === '') {
    return (
      <View style={styles.screen}>
        <ScreenHeader title="Starting soon" />
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      </View>
    );
  }

  const header = (
    <View style={styles.header}>
      <View style={styles.searchRow}>
        <View style={styles.search}>
          <Ionicons name="search" size={18} color={colors.muted} />
          <TextInput
            style={styles.searchInput}
            value={query}
            onChangeText={setQuery}
            placeholder="Search Sparks, places, categories"
            placeholderTextColor={colors.faint}
            returnKeyType="search"
            clearButtonMode="while-editing"
            autoCorrect={false}
            accessibilityLabel="Search Sparks"
          />
        </View>
        <Pressable onPress={() => setSheetOpen(true)} accessibilityRole="button" accessibilityLabel="Filters" style={styles.filterBtn}>
          <Ionicons name="options-outline" size={20} color={colors.ink} />
          {activeCount > 0 && (
            <View style={styles.filterCount}>
              <Text style={styles.filterCountText}>{activeCount}</Text>
            </View>
          )}
        </Pressable>
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Starting soon" />
      <FlatList
        style={styles.flex}
        data={sparks ?? []}
        keyExtractor={(s) => s.id}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item }) => <FeaturedCard spark={item} onPress={() => navigation.navigate('Spark', { id: item.id, title: item.title })} />}
        ListHeaderComponent={header}
        onEndReached={() => {
          if (hasMore && !loadingMore) void loadPage(false);
        }}
        onEndReachedThreshold={0.5}
        ListFooterComponent={loadingMore ? <ActivityIndicator color={colors.primary} style={styles.footer} /> : undefined}
        ListEmptyComponent={
          <Text style={styles.empty}>
            {searchText ? `No Sparks match "${searchText}".` : activeCount > 0 ? 'No Sparks match these filters.' : 'No Sparks nearby yet.'}
          </Text>
        }
      />
      <FilterSheet visible={sheetOpen} filters={filters} onChange={setFilters} onClose={() => setSheetOpen(false)} onReset={() => setFilters(DEFAULT_FILTERS)} />
    </View>
  );
}

const PAGE = 20;

const styles = themedStyles(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  list: { padding: space.xl, gap: space.md, paddingBottom: 40 },
  header: { gap: space.md, marginBottom: space.xs },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  search: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: colors.surface, borderRadius: radius.pill, paddingHorizontal: space.lg, height: 48 },
  searchInput: { flex: 1, fontSize: 16, color: colors.ink, letterSpacing: 0, fontWeight: '400', paddingVertical: 0 },
  filterBtn: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  filterCount: { position: 'absolute', top: -2, right: -2, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  filterCountText: { color: colors.onPrimary, fontSize: 10, fontWeight: '800' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  error: { color: colors.danger, fontSize: 13 },
  empty: { color: colors.muted, textAlign: 'center', marginTop: 40 },
  footer: { paddingVertical: space.lg },
}));
