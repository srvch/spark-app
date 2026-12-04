import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { api, ApiError } from '../api';
import type { RootProps } from '../navigation';
import { addDays, daysBetween, dayFromToday, tripRange, type Trip } from '../trip';
import { colors, radius, space, themedStyles } from '../theme';
import type { Place } from '../types';

const START_CHOICES = [
  { label: 'Today', offset: 0 },
  { label: 'Tomorrow', offset: 1 },
  { label: 'In a week', offset: 7 },
];
const LENGTH_CHOICES = [2, 4, 7, 14];

/**
 * Travel mode (Host Pro). Plan one trip: the city you are going to, and the days you will be there.
 * Browse can then look at that city. Only you see your trip.
 */
export function TravelPlanScreen({ route, navigation }: RootProps<'TravelPlan'>) {
  const insets = useSafeAreaInsets();
  const picked = route.params?.place;
  const [loaded, setLoaded] = useState(false);
  const [place, setPlace] = useState<Place | null>(null);
  const [hasTrip, setHasTrip] = useState(false);
  const [from, setFrom] = useState(dayFromToday(1));
  const [days, setDays] = useState(4);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Show the trip already planned, if there is one.
  useEffect(() => {
    let alive = true;
    api<{ trip: Trip | null }>('/me/travel')
      .then(({ trip }) => {
        if (!alive || !trip) return;
        setHasTrip(true);
        setPlace({ name: trip.label, label: trip.label, lat: trip.lat, lng: trip.lng });
        setFrom(trip.from);
        setDays(daysBetween(trip.from, trip.until));
      })
      .catch(() => undefined)
      .finally(() => {
        if (alive) setLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  // A city picked on the area screen.
  useEffect(() => {
    if (picked) setPlace(picked);
  }, [picked]);

  const until = addDays(from, days - 1);

  async function save() {
    if (!place) {
      setError('Choose the city you are going to.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api('/me/travel', {
        method: 'PUT',
        body: { label: place.label || place.name, lat: place.lat, lng: place.lng, from, until },
      });
      navigation.goBack();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not save the trip. Try again.');
    } finally {
      setBusy(false);
    }
  }

  function removeTrip() {
    Alert.alert('Remove this trip?', 'Browse goes back to your own area.', [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          void api('/me/travel', { method: 'DELETE' })
            .then(() => navigation.goBack())
            .catch(() => setError('Could not remove the trip. Try again.'));
        },
      },
    ]);
  }

  return (
    <View style={[styles.screen, { paddingTop: insets.top + space.sm }]}>
      <View style={styles.header}>
        <Pressable onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="Close travel" style={styles.close}>
          <Ionicons name="close" size={22} color={colors.ink} />
        </Pressable>
        <Text style={styles.title}>Travel mode</Text>
        <View style={styles.spacer} />
      </View>

      {!loaded ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.lead}>Plan one trip. Browse can then look at the city you are going to, before you arrive.</Text>

          <Text style={styles.label}>Where are you going?</Text>
          <Pressable
            onPress={() => navigation.navigate('AreaPicker', { target: 'trip' })}
            accessibilityRole="button"
            accessibilityLabel="Choose the city"
            style={styles.card}
          >
            <Ionicons name="location-outline" size={20} color={colors.primary} />
            <Text style={[styles.cardText, !place && styles.placeholder]} numberOfLines={1}>
              {place ? place.label || place.name : 'Choose a city'}
            </Text>
            <Ionicons name="chevron-forward" size={16} color={colors.muted} />
          </Pressable>

          <Text style={styles.label}>When do you start?</Text>
          <View style={styles.chips}>
            {START_CHOICES.map((c) => {
              const on = from === dayFromToday(c.offset);
              return (
                <Pressable key={c.label} onPress={() => setFrom(dayFromToday(c.offset))} accessibilityRole="button" style={[styles.chip, on && styles.chipOn]}>
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>{c.label}</Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={styles.label}>How long?</Text>
          <View style={styles.chips}>
            {LENGTH_CHOICES.map((n) => {
              const on = days === n;
              return (
                <Pressable key={n} onPress={() => setDays(n)} accessibilityRole="button" style={[styles.chip, on && styles.chipOn]}>
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>{n} days</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.summary}>{tripRange(from, until)}</Text>

          {error !== '' && <Text style={styles.error}>{error}</Text>}

          <Pressable onPress={() => void save()} disabled={busy} accessibilityRole="button" style={[styles.primary, busy && styles.disabled]}>
            <Text style={styles.primaryText}>{busy ? 'Saving…' : hasTrip ? 'Update trip' : 'Save trip'}</Text>
          </Pressable>
          {hasTrip && (
            <Pressable onPress={removeTrip} accessibilityRole="button" style={styles.secondary}>
              <Text style={styles.secondaryText}>Remove trip</Text>
            </Pressable>
          )}

          <Text style={styles.hint}>One trip at a time, up to 30 days. Only you see it.</Text>
        </ScrollView>
      )}
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: space.lg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.sm },
  close: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  spacer: { width: 40, height: 40 },
  title: { fontSize: 17, fontWeight: '800', color: colors.ink },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { paddingBottom: 40, gap: space.sm },
  lead: { fontSize: 15, color: colors.muted, lineHeight: 21, marginBottom: space.sm },
  label: { fontSize: 13, fontWeight: '700', color: colors.muted, marginTop: space.md, letterSpacing: 0.3 },
  card: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.surface },
  cardText: { flex: 1, fontSize: 16, fontWeight: '600', color: colors.ink },
  placeholder: { color: colors.faint, fontWeight: '400' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: { paddingHorizontal: 16, height: 38, borderRadius: radius.pill, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  chipOn: { backgroundColor: colors.primary },
  chipText: { fontSize: 14, fontWeight: '700', color: colors.ink },
  chipTextOn: { color: colors.onPrimary },
  summary: { fontSize: 15, fontWeight: '700', color: colors.ink, marginTop: space.xs },
  error: { fontSize: 14, color: colors.danger, marginTop: space.sm },
  primary: { height: 52, borderRadius: radius.lg, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginTop: space.md },
  primaryText: { fontSize: 16, fontWeight: '800', color: colors.onPrimary },
  disabled: { opacity: 0.5 },
  secondary: { height: 46, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { fontSize: 15, fontWeight: '700', color: colors.danger },
  hint: { fontSize: 13, color: colors.faint, marginTop: space.sm, textAlign: 'center' },
}));
