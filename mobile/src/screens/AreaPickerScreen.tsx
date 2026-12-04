import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, ScrollView, StyleSheet, Text, View, TextInput} from 'react-native';
import MapView, { PROVIDER_GOOGLE } from 'react-native-maps';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../api';
import { FALLBACK_LOCATION } from '../config';
import { currentPoint } from '../location';
import { addRecent, clearRecent, loadRecent } from '../recentPlaces';
import { setBrowsePlace, useBrowsePlace } from '../areaStore';
import { ScreenHeader } from '../components/ScreenHeader';
import type { RootProps } from '../navigation';
import { colors, radius, space, themedStyles } from '../theme';
import type { Place } from '../types';

type Region = { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number };

/**
 * Choose where a Spark is or where Browse looks. Three ways in: search, current location, or pin a new address on the map.
 * Recent places are kept on the device.
 */
export function AreaPickerScreen({ route, navigation }: RootProps<'AreaPicker'>) {
  const { target, current } = route.params;
  const browsePlace = useBrowsePlace();
  const [mode, setMode] = useState<'search' | 'map'>('search');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Place[]>([]);
  const [note, setNote] = useState('');
  const [recent, setRecent] = useState<Place[]>([]);
  const [locating, setLocating] = useState(false);
  const [region, setRegion] = useState<Region | null>(null);
  const [pinned, setPinned] = useState<Place | null>(null);
  const [pinning, setPinning] = useState(false);
  const pinTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    void loadRecent().then(setRecent);
  }, []);

  // Server search, after the person stops typing for 300 ms.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      setNote('');
      return;
    }
    let cancelled = false;
    const t = setTimeout(() => {
      api<Place[]>(`/geocode/search?q=${encodeURIComponent(q)}`)
        .then((rows) => {
          if (cancelled) return;
          setResults(rows);
          setNote(rows.length === 0 ? 'No places found. Try another name.' : '');
        })
        .catch(() => {
          if (cancelled) return;
          setResults([]);
          setNote('Place search is unavailable right now.');
        });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [query]);

  /** Turns coordinates into a readable place using the phone's geocoder. */
  async function placeAt(lat: number, lng: number): Promise<Place> {
    const [a] = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng });
    const name = a?.district ?? a?.subregion ?? a?.city ?? a?.name ?? 'Pinned spot';
    // Drop repeated parts, e.g. when the street and the district share a name.
    const parts = [a?.street ?? a?.name, a?.district, a?.city].filter((x): x is string => Boolean(x));
    const label = [...new Set(parts)].join(', ') || name;
    return { name, label, lat, lng };
  }

  /** Sends the chosen place back: to Browse's area, or to the Spark form. */
  function choose(p: Place) {
    Keyboard.dismiss();
    void addRecent(p);
    if (target === 'browse') {
      setBrowsePlace(p);
      navigation.goBack();
    } else if (target === 'trip') {
      navigation.navigate({ name: 'TravelPlan', params: { place: p }, merge: true });
    } else {
      navigation.navigate({ name: 'Create', params: { place: p }, merge: true });
    }
  }

  async function useCurrentLocation() {
    setLocating(true);
    setNote('');
    try {
      const { point, denied } = await currentPoint();
      if (denied) {
        setNote('Turn on location for this app to use your current location.');
        return;
      }
      choose(await placeAt(point.lat, point.lng));
    } catch {
      setNote('Could not read your location. Try again.');
    } finally {
      setLocating(false);
    }
  }

  /** Opens the map centred on the person, with the pin's address filled in. */
  async function openMap() {
    let start = FALLBACK_LOCATION;
    try {
      start = (await currentPoint()).point;
    } catch {
      // Keep the default city when location is unavailable.
    }
    setRegion({ latitude: start.lat, longitude: start.lng, latitudeDelta: 0.01, longitudeDelta: 0.01 });
    setMode('map');
    setPinning(true);
    placeAt(start.lat, start.lng)
      .then(setPinned)
      .catch(() => setPinned(null))
      .finally(() => setPinning(false));
  }

  /** Each time the map settles, read the address under the pin. */
  function onRegionSettled(r: Region) {
    if (pinTimer.current) clearTimeout(pinTimer.current);
    setPinning(true);
    pinTimer.current = setTimeout(() => {
      placeAt(r.latitude, r.longitude)
        .then(setPinned)
        .catch(() => setPinned(null))
        .finally(() => setPinning(false));
    }, 400);
  }

  async function clearHistory() {
    await clearRecent();
    setRecent([]);
  }

  const selectedLabel = target === 'browse' ? browsePlace?.label ?? browsePlace?.name : current;

  if (mode === 'map' && region) {
    return (
      <View style={styles.screen}>
        <ScreenHeader title="Pin your address" onBack={() => setMode('search')} />
        <View style={styles.mapWrap}>
          <MapView provider={PROVIDER_GOOGLE} style={StyleSheet.absoluteFill} initialRegion={region} onRegionChangeComplete={onRegionSettled} />
          <View pointerEvents="none" style={styles.pin}>
            <Ionicons name="location" size={40} color={colors.primary} />
          </View>
        </View>
        <View style={styles.mapCard}>
          <Text style={styles.label}>Pinned address</Text>
          <Text style={styles.address} numberOfLines={2}>
            {pinned?.label ?? (pinning ? 'Finding address…' : 'Move the map to set the pin')}
          </Text>
          <Pressable
            onPress={() => pinned && choose(pinned)}
            disabled={!pinned}
            accessibilityRole="button"
            style={({ pressed }) => [styles.cta, !pinned && styles.ctaOff, pressed && styles.pressed]}
          >
            <Text style={styles.ctaText}>Confirm address</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const showingResults = query.trim().length >= 2;

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Area" />
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        {selectedLabel ? (
          <View style={styles.card}>
            <Text style={styles.label}>Selected</Text>
            <Text style={styles.selected}>{selectedLabel}</Text>
          </View>
        ) : null}

        <View style={styles.searchBox}>
          <Ionicons name="search" size={18} color={colors.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search for an area"
            placeholderTextColor={colors.faint}
            style={styles.searchInput}
            returnKeyType="search"
            accessibilityLabel="Search for an area"
          />
        </View>

        <View style={styles.card}>
          <Pressable onPress={useCurrentLocation} disabled={locating} accessibilityRole="button" style={styles.actionRow}>
            <View style={styles.actionIcon}>
              {locating ? <ActivityIndicator color={colors.primary} /> : <Ionicons name="navigate" size={18} color={colors.primary} />}
            </View>
            <View style={styles.actionText}>
              <Text style={styles.actionTitle}>{locating ? 'Finding you…' : 'Use current location'}</Text>
              <Text style={styles.actionSub}>Uses where your phone is now</Text>
            </View>
          </Pressable>
          <View style={styles.divider} />
          <Pressable onPress={openMap} accessibilityRole="button" style={styles.actionRow}>
            <View style={styles.actionIcon}>
              <Ionicons name="add" size={20} color={colors.primary} />
            </View>
            <View style={styles.actionText}>
              <Text style={styles.actionTitle}>Add new address</Text>
              <Text style={styles.actionSub}>Pin it on the map</Text>
            </View>
          </Pressable>
        </View>

        {showingResults ? (
          <>
            <Text style={styles.sectionLabel}>Results</Text>
            <View style={styles.card}>
              {results.map((p, i) => (
                <Pressable key={`${p.name}-${p.lat}-${p.lng}`} onPress={() => choose(p)} accessibilityRole="button" style={[styles.placeRow, i > 0 && styles.divider]}>
                  <Text style={styles.placeName}>{p.name}</Text>
                  <Text style={styles.placeLabel} numberOfLines={1}>{p.label}</Text>
                </Pressable>
              ))}
              {results.length === 0 && note !== '' && <Text style={styles.note}>{note}</Text>}
            </View>
          </>
        ) : recent.length > 0 ? (
          <>
            <View style={styles.sectionRow}>
              <Text style={styles.sectionLabel}>Recent</Text>
              <Pressable onPress={clearHistory} accessibilityRole="button" hitSlop={8}>
                <Text style={styles.clear}>Clear</Text>
              </Pressable>
            </View>
            <View style={styles.card}>
              {recent.map((p, i) => (
                <Pressable key={`${p.label}-${p.lat}`} onPress={() => choose(p)} accessibilityRole="button" style={[styles.placeRow, i > 0 && styles.divider]}>
                  <Text style={styles.placeName}>{p.name}</Text>
                  <Text style={styles.placeLabel} numberOfLines={1}>{p.label}</Text>
                </Pressable>
              ))}
            </View>
          </>
        ) : null}

        {!showingResults && note !== '' && <Text style={styles.note}>{note}</Text>}
      </ScrollView>
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  body: { paddingHorizontal: space.xl, paddingBottom: 40, gap: space.md },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, paddingHorizontal: space.lg, paddingVertical: space.md, gap: space.xs },
  label: { fontSize: 12, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  selected: { fontSize: 17, fontWeight: '700', color: colors.ink },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: colors.surface, borderRadius: radius.lg, paddingHorizontal: space.lg, height: 50 },
  searchInput: { flex: 1, fontSize: 16, color: colors.ink, height: 50 },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  actionIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  actionText: { flex: 1, gap: 2 },
  actionTitle: { fontSize: 16, fontWeight: '700', color: colors.ink },
  actionSub: { fontSize: 13, color: colors.muted },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginLeft: 4 },
  sectionLabel: { fontSize: 12, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5, marginLeft: 4 },
  clear: { fontSize: 13, fontWeight: '700', color: colors.primary },
  placeRow: { paddingVertical: 12, gap: 2 },
  placeName: { fontSize: 16, fontWeight: '600', color: colors.ink },
  placeLabel: { fontSize: 13, color: colors.muted },
  note: { fontSize: 13, color: colors.muted, paddingVertical: 8, marginLeft: 4 },

  mapWrap: { flex: 1 },
  pin: { position: 'absolute', top: '50%', left: '50%', marginLeft: -20, marginTop: -40, width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  mapCard: { backgroundColor: colors.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: space.xl, gap: space.sm },
  address: { fontSize: 16, fontWeight: '600', color: colors.ink, minHeight: 40 },
  cta: { height: 54, borderRadius: radius.lg, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginTop: space.sm },
  ctaOff: { opacity: 0.4 },
  ctaText: { color: colors.onPrimary, fontSize: 17, fontWeight: '700' },
  pressed: { transform: [{ scale: 0.98 }] },
}));
