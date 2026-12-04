import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { api, ApiError } from '../api';
import { ScreenHeader } from '../components/ScreenHeader';
import { colors, radius, space, themedStyles } from '../theme';

interface CrashReport {
  id: string;
  message: string;
  context: string;
  app_version: string;
  createdAt: string;
  stack: string;
}

/** When something happened, in words: "5 Dec, 14:32". */
function when(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

/** Crash and error reports from phones. Admins only. Tap a report to see where it came from. */
export function AdminCrashesScreen() {
  const [items, setItems] = useState<CrashReport[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await api<{ items: CrashReport[] }>('/admin/client-errors');
      setItems(res.items);
      setError('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load the reports');
      setItems([]);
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
      <ScreenHeader title="Crash reports" />
      {items === null ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(r) => r.id}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={colors.primary} />}
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={styles.empty}>{error || 'No crash reports. The app has been quiet.'}</Text>
            </View>
          }
          renderItem={({ item }) => {
            const expanded = open === item.id;
            return (
              <Pressable onPress={() => setOpen(expanded ? null : item.id)} accessibilityRole="button" style={styles.card}>
                <Text style={styles.message} numberOfLines={expanded ? undefined : 2}>{item.message}</Text>
                <Text style={styles.meta}>
                  {item.context || 'app'} · v{item.app_version || '?'} · {when(item.createdAt)}
                </Text>
                {expanded && item.stack !== '' && <Text style={styles.stack}>{item.stack}</Text>}
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  list: { padding: space.lg, gap: space.sm },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, gap: space.xs },
  message: { fontSize: 15, fontWeight: '700', color: colors.ink, lineHeight: 20 },
  meta: { fontSize: 12, color: colors.muted },
  stack: { fontSize: 11, color: colors.inkSoft, fontFamily: 'Menlo', marginTop: space.xs, lineHeight: 15 },
  empty: { fontSize: 15, color: colors.muted, textAlign: 'center' },
}));
