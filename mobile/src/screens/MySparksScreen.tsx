import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Text, View, StyleSheet } from 'react-native';
import { useFocusEffect, useNavigation, type NavigationProp } from '@react-navigation/native';
import { api, ApiError } from '../api';
import { SparkCard } from '../components/SparkCard';
import { ScreenHeader } from '../components/ScreenHeader';
import type { RootStackParamList } from '../navigation';
import { colors, space } from '../theme';
import type { SparkSummary } from '../types';

/** Every Spark you host or have joined in the next week. Opened from "See all" on Browse. */
export function MySparksScreen() {
  const nav = useNavigation<NavigationProp<RootStackParamList>>();
  const [rows, setRows] = useState<SparkSummary[] | null>(null);
  const [error, setError] = useState('');

  useFocusEffect(
    useCallback(() => {
      api<SparkSummary[]>('/sparks/mine')
        .then((r) => {
          setRows(r);
          setError('');
        })
        .catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load your Sparks'));
    }, []),
  );

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Your Sparks" />
      {rows === null && error === '' ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={rows ?? []}
          keyExtractor={(s) => s.id}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => <SparkCard spark={item} onPress={() => nav.navigate('Spark', { id: item.id, title: item.title })} />}
          ListHeaderComponent={error ? <Text style={styles.error}>{error}</Text> : <Text style={styles.sub}>Next 7 days</Text>}
          ListEmptyComponent={error ? undefined : <Text style={styles.empty}>You have no Sparks in the next 7 days.</Text>}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { paddingHorizontal: space.xl, paddingBottom: 40, gap: space.md },
  sub: { fontSize: 13, color: colors.muted, fontWeight: '600', marginBottom: space.sm },
  empty: { fontSize: 15, color: colors.muted, textAlign: 'center', marginTop: 60 },
  error: { color: colors.danger, fontSize: 14, marginBottom: space.sm },
});
