import { useCallback } from 'react';
import { ActivityIndicator, Alert, Pressable, SectionList, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useNavigation, type NavigationProp } from '@react-navigation/native';
import { api, ApiError } from '../api';
import { groupNotifications, notifyNotificationsChanged, useNotifications } from '../notifications';
import type { RootStackParamList } from '../navigation';
import { colors, radius, space, type, themedStyles } from '../theme';
import { ScreenHeader } from '../components/ScreenHeader';
import type { NotificationItem } from '../types';

/** Every notification from Sparks and chats, grouped by day. Unread rows carry a dot. */
export function InboxScreen() {
  const nav = useNavigation<NavigationProp<RootStackParamList>>();
  const { items, unread, loading, error, reload } = useNotifications();
  const sections = groupNotifications(items);

  // Refresh whenever the tab comes back into focus, so a chat message seen elsewhere clears here too.
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  async function markAllRead() {
    try {
      await api('/notifications/read', { method: 'POST' });
      notifyNotificationsChanged();
    } catch (e) {
      Alert.alert('Could not mark as read', e instanceof ApiError ? e.message : 'Try again in a moment.');
    }
  }

  async function markRead(n: NotificationItem) {
    if (n.read) return;
    try {
      await api(`/notifications/${n.id}/read`, { method: 'POST' });
      notifyNotificationsChanged();
    } catch {
      // Already read elsewhere: the reload shows the true state.
      notifyNotificationsChanged();
    }
  }

  async function remove(n: NotificationItem) {
    try {
      await api(`/notifications/${n.id}`, { method: 'DELETE' });
      notifyNotificationsChanged();
    } catch (e) {
      Alert.alert('Could not delete', e instanceof ApiError ? e.message : 'Try again in a moment.');
    }
  }

  /** Tapping opens the Spark (or chat) the notice is about and marks it read. */
  function open(n: NotificationItem) {
    void markRead(n);
    if (n.sparkId) nav.navigate('Spark', { id: n.sparkId });
  }

  /** Long press offers the row actions. A swipe library is not installed, so this stays an Alert. */
  function actions(n: NotificationItem) {
    Alert.alert(n.title, undefined, [
      ...(n.read ? [] : [{ text: 'Mark as read', onPress: () => void markRead(n) }]),
      { text: 'Delete', style: 'destructive' as const, onPress: () => void remove(n) },
      { text: 'Cancel', style: 'cancel' as const },
    ]);
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader
        title="Inbox"
        right={
          unread > 0 ? (
            <Pressable onPress={markAllRead} accessibilityRole="button" style={({ pressed }) => [styles.markAll, pressed && styles.pressed]}>
              <Text style={styles.markAllText}>Mark all read</Text>
            </Pressable>
          ) : undefined
        }
      />
      <View style={styles.body}>
        <Text style={styles.sub}>{unread > 0 ? `${unread} unread` : 'You are all caught up'}</Text>

      {error !== '' && (
        <Pressable onPress={reload} accessibilityRole="button" style={styles.errorBox}>
          <Text style={styles.errorText}>{error} Tap to retry.</Text>
        </Pressable>
      )}

      {loading && items.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : items.length === 0 && error === '' ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>Nothing yet</Text>
          <Text style={styles.sub}>When someone joins your Spark or messages a chat you are in, it shows up here.</Text>
        </View>
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(n) => n.id}
          contentContainerStyle={styles.list}
          stickySectionHeadersEnabled={false}
          renderSectionHeader={({ section }) => <Text style={styles.sectionTitle}>{section.title}</Text>}
          renderItem={({ item, index, section }) => (
            <Pressable
              onPress={() => open(item)}
              onLongPress={() => actions(item)}
              accessibilityRole="button"
              accessibilityLabel={`${item.read ? '' : 'Unread. '}${item.title}`}
              style={({ pressed }) => [
                styles.row,
                index === 0 && styles.rowFirst,
                index === section.data.length - 1 && styles.rowLast,
                pressed && styles.pressed,
              ]}
            >
              <View style={[styles.dot, item.read && styles.dotRead]} />
              <View style={styles.rowText}>
                <Text style={[styles.rowTitle, item.read && styles.rowTitleRead]}>{item.title}</Text>
                <Text style={styles.rowTime}>{timeLabel(item.createdAt)}</Text>
              </View>
            </Pressable>
          )}
        />
      )}
      </View>
    </View>
  );
}

/** Time of day for today, weekday for the last week, date otherwise. */
function timeLabel(iso: string): string {
  const d = new Date(iso);
  const days = (Date.now() - d.getTime()) / (24 * 60 * 60 * 1000);
  if (days < 1) return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (days < 7) return d.toLocaleDateString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  return d.toLocaleDateString([], { day: 'numeric', month: 'short' });
}

const styles = themedStyles(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  body: { flex: 1, paddingHorizontal: space.xl },
  header: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: space.md },
  sub: { ...type.caption, marginTop: 2 },
  markAll: { height: 36, paddingHorizontal: space.lg, borderRadius: radius.pill, backgroundColor: colors.primarySoft, justifyContent: 'center' },
  markAllText: { color: colors.primary, fontWeight: '700', fontSize: 13 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.sm, paddingBottom: 120 },
  emptyTitle: { ...type.headline },
  errorBox: { marginTop: space.lg, padding: space.lg, borderRadius: radius.md, backgroundColor: '#FBE9E7' },
  errorText: { color: colors.danger, fontSize: 14, fontWeight: '600' },
  list: { paddingTop: space.lg, paddingBottom: 120 },
  sectionTitle: { ...type.label, color: colors.muted, textTransform: 'uppercase', marginTop: space.lg, marginBottom: space.sm, marginLeft: 4 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  rowFirst: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  rowLast: { borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg, borderBottomWidth: 0 },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.primary },
  dotRead: { backgroundColor: 'transparent' },
  rowText: { flex: 1, gap: 3 },
  rowTitle: { fontSize: 15, fontWeight: '700', color: colors.ink, lineHeight: 20 },
  rowTitleRead: { fontWeight: '400', color: colors.muted },
  rowTime: { fontSize: 12, color: colors.faint },
  pressed: { opacity: 0.85 },
}));
