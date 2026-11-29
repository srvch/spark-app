import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from 'react-native';
import { api, ApiError } from '../api';
import type { RootStackParamList } from '../navigation';
import { colors, space } from '../theme';
import type { SparkSummary } from '../types';
import { SparkCard } from '../components/SparkCard';
import { ScreenHeader } from '../components/ScreenHeader';

/** Every Spark near you, opened from "See all" on Browse. */
export function AllSparksScreen({
  route,
  navigation,
}: {
  route: { params: RootStackParamList['AllSparks'] };
  navigation: { navigate: (...args: ['Spark', RootStackParamList['Spark']]) => void };
}) {
  const [sparks, setSparks] = useState<SparkSummary[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    void (async () => {
      const p = route.params;
      try {
        const params = new URLSearchParams({ lat: String(p.lat), lng: String(p.lng), radiusM: '5000' });
        setSparks(await api<SparkSummary[]>(`/sparks?${params}`));
      } catch (e) {
        setError(e instanceof ApiError ? e.message : 'Could not load Sparks');
      }
    })();
  }, [route.params]);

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

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Starting soon" />
    <FlatList
      style={styles.flex}
      data={sparks ?? []}
      keyExtractor={(s) => s.id}
      contentContainerStyle={styles.list}
      renderItem={({ item }) => <SparkCard spark={item} onPress={() => navigation.navigate('Spark', { id: item.id, title: item.title })} />}
      ListHeaderComponent={error ? <Text style={styles.error}>{error}</Text> : undefined}
      ListEmptyComponent={<Text style={styles.empty}>No Sparks nearby yet.</Text>}
    />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  list: { padding: space.xl, gap: space.md, paddingBottom: 40 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  error: { color: colors.danger, fontSize: 13, marginBottom: space.md },
  empty: { color: colors.muted, textAlign: 'center', marginTop: 40 },
});
