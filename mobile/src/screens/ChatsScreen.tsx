import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useNavigation, type NavigationProp } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { api, ApiError } from '../api';
import { CATEGORY_IMAGE } from '../categoryImages';
import { CATEGORY_LABEL, type Category } from '../config';
import { formatWhen } from '../components/SparkCard';
import { ScreenHeader } from '../components/ScreenHeader';
import type { RootStackParamList } from '../navigation';
import { colors, radius, space, type, themedStyles } from '../theme';
import type { SparkSummary } from '../types';

/** A Spark from /sparks/mine, with the viewer's place in it. */
type MineRow = SparkSummary & { myStatus: 'host' | 'joined' | 'requested' | 'waitlisted' | null };

/** The chats of the Sparks you host or have joined. Opening one goes to its chat. */
export function ChatsScreen() {
  const nav = useNavigation<NavigationProp<RootStackParamList>>();
  const [rows, setRows] = useState<MineRow[] | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const all = await api<MineRow[]>('/sparks/mine');
      const chats = all
        .filter((s) => s.myStatus === 'host' || s.myStatus === 'joined')
        .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());
      setRows(chats);
      setError('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load your chats');
      setRows((r) => r ?? []);
    }
  }, []);

  // Refresh when the tab comes back into focus, so a Spark joined elsewhere shows up here.
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function onRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Chats" />
      <Text style={styles.sub}>{rows ? `${rows.length} ${rows.length === 1 ? 'Spark' : 'Sparks'}` : ' '}</Text>

      {error !== '' && (
        <Pressable onPress={() => void load()} accessibilityRole="button" style={styles.errorBox}>
          <Text style={styles.errorText}>{error}. Tap to retry.</Text>
        </Pressable>
      )}

      {rows === null ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(s) => s.id}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
          ListEmptyComponent={
            error === '' ? (
              <View style={styles.empty}>
                <View style={styles.emptyIcon}>
                  <Ionicons name="chatbubbles-outline" size={30} color={colors.primary} />
                </View>
                <Text style={styles.emptyTitle}>No chats yet</Text>
                <Text style={styles.sub}>Join a Spark and its chat opens here.</Text>
              </View>
            ) : undefined
          }
          renderItem={({ item }) => {
            const category = item.category as Category;
            const who = item.myStatus === 'host' ? "You're hosting" : "You're going";
            return (
              <Pressable
                onPress={() => nav.navigate('Chat', { id: item.id, title: item.title })}
                accessibilityRole="button"
                accessibilityLabel={`${item.title}, chat`}
                style={({ pressed }) => [styles.row, pressed && styles.pressed]}
              >
                <View style={styles.tile}>
                  <Image source={CATEGORY_IMAGE[category]} style={styles.tileImage} resizeMode="contain" />
                </View>
                <View style={styles.body}>
                  <Text style={styles.title} numberOfLines={1}>
                    {item.title}
                  </Text>
                  <Text style={styles.meta} numberOfLines={1}>
                    {who} · {formatWhen(item.startsAt)}
                  </Text>
                  <Text style={styles.meta} numberOfLines={1}>
                    {CATEGORY_LABEL[category]} · {item.joinedCount} in chat
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.faint} />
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
  sub: { ...type.caption, marginTop: 2, paddingHorizontal: space.xl },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { paddingHorizontal: space.xl, paddingTop: space.lg, paddingBottom: 130, gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.md },
  tile: { width: 56, height: 56, borderRadius: 16, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  tileImage: { width: 38, height: 38 },
  body: { flex: 1, minWidth: 0, gap: 2 },
  title: { fontSize: 16, fontWeight: '700', color: colors.ink },
  meta: { fontSize: 13, color: colors.muted },
  empty: { alignItems: 'center', gap: space.sm, paddingTop: 80 },
  emptyTitle: { ...type.headline },
  emptyIcon: { width: 64, height: 64, borderRadius: 22, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  errorBox: { marginHorizontal: space.xl, marginTop: space.md, padding: space.md, borderRadius: radius.md, backgroundColor: '#FBE9E7' },
  errorText: { color: colors.danger, fontSize: 13, fontWeight: '600' },
  pressed: { opacity: 0.85 },
}));
