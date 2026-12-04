import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../api';
import type { RootProps } from '../navigation';
import { ScreenHeader } from '../components/ScreenHeader';
import { CATEGORY_LABEL, type Category } from '../config';
import { formatWhen } from '../components/SparkCard';
import { colors, radius, space, themedStyles } from '../theme';

interface Saved {
  id: string;
  title: string;
  category: string;
  areaLabel: string;
  startsAt: string;
  status: string;
}

/** Sparks you saved. The list stays on your phone from the last time it loaded, so it opens with no signal too. */
export function SavedSparksScreen({ navigation }: RootProps<'Saved'>) {
  const [items, setItems] = useState<Saved[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api<{ items: Saved[] }>('/me/saved');
      setItems(res.items);
    } catch {
      setItems((cur) => cur ?? []);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Saved Sparks" />
      {items === null ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(s) => s.id}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={colors.primary} />}
          ListEmptyComponent={
            <View style={styles.center}>
              <Ionicons name="bookmark-outline" size={36} color={colors.faint} />
              <Text style={styles.empty}>Tap the bookmark on a Spark to keep it here.</Text>
            </View>
          }
          renderItem={({ item }) => (
            <Pressable onPress={() => navigation.navigate('Spark', { id: item.id, title: item.title })} accessibilityRole="button" style={styles.card}>
              <Text style={styles.kicker}>
                {CATEGORY_LABEL[item.category as Category] ?? item.category} · {formatWhen(item.startsAt)}
              </Text>
              <Text style={styles.title}>{item.title}</Text>
              <Text style={styles.meta}>{item.areaLabel}{item.status === 'cancelled' ? ' · Cancelled' : ''}</Text>
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl, gap: space.sm, marginTop: 80 },
  list: { padding: space.lg, gap: space.sm },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, gap: 4 },
  kicker: { fontSize: 12, fontWeight: '700', color: colors.primary },
  title: { fontSize: 17, fontWeight: '800', color: colors.ink },
  meta: { fontSize: 13, color: colors.muted },
  empty: { fontSize: 15, color: colors.muted, textAlign: 'center' },
}));
