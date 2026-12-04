import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { api, ApiError } from '../api';
import type { RootProps } from '../navigation';
import type { SparkDetail } from '../types';
import { ScreenHeader } from '../components/ScreenHeader';
import { colors, radius, space, themedStyles } from '../theme';

type Tab = 'going' | 'requests' | 'replies';
type Reply = { id: string; name: string; answer: 'going' | 'maybe' | 'no'; createdAt: string };

const ANSWER_LABEL: Record<Reply['answer'], string> = { going: 'Going', maybe: 'Maybe', no: 'Can’t make it' };
const THIRTY_MIN = 30 * 60_000;

/** For the host: who is going, who is asking to join, and the replies to the invitation card. */
export function PeopleScreen({ route }: RootProps<'People'>) {
  const { id } = route.params;
  const [spark, setSpark] = useState<SparkDetail | null>(null);
  const [replies, setReplies] = useState<Reply[]>([]);
  const [tab, setTab] = useState<Tab>('going');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [detail, list] = await Promise.all([api<SparkDetail>(`/sparks/${id}`), api<{ replies: Reply[] }>(`/sparks/${id}/replies`)]);
      setSpark(detail);
      setReplies(list.replies);
      setError('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load the people');
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function act(key: string, path: string, method: 'POST' | 'DELETE' = 'POST') {
    setBusy(key);
    try {
      await api(path, { method });
      await load();
    } catch (e) {
      Alert.alert('Could not update', e instanceof ApiError ? e.message : 'Try again in a moment.');
    } finally {
      setBusy(null);
    }
  }

  if (!spark) {
    return (
      <View style={styles.screen}>
        <ScreenHeader title="People" />
        <View style={styles.center}>{error ? <Text style={styles.empty}>{error}</Text> : <ActivityIndicator color={colors.primary} />}</View>
      </View>
    );
  }

  const going = (spark.members ?? []).filter((m) => m.status === 'joined');
  const requests = (spark.members ?? []).filter((m) => m.status === 'requested');
  const started = Date.now() >= new Date(spark.startsAt).getTime() - THIRTY_MIN;
  const ended = Date.now() >= new Date(spark.endsAt).getTime();

  return (
    <View style={styles.screen}>
      <ScreenHeader title="People" />
      <View style={styles.tabs}>
        {([
          ['going', `Going · ${going.length}`],
          ['requests', `Requests · ${requests.length}`],
          ['replies', `Replies · ${replies.length}`],
        ] as [Tab, string][]).map(([key, label]) => (
          <Pressable key={key} onPress={() => setTab(key)} accessibilityRole="tab" accessibilityState={{ selected: tab === key }} style={[styles.tab, tab === key && styles.tabOn]}>
            <Text style={[styles.tabText, tab === key && styles.tabTextOn]}>{label}</Text>
          </Pressable>
        ))}
      </View>

      <ScrollView contentContainerStyle={styles.list}>
        {tab === 'going' &&
          (going.length === 0 ? (
            <Text style={styles.empty}>No one has joined yet. Share the Spark or your invitation to bring people in.</Text>
          ) : (
            going.map((m) => (
              <View key={m.userId} style={styles.row}>
                <View style={styles.rowText}>
                  <Text style={styles.name}>{m.displayName ?? 'Someone'}</Text>
                  <Text style={styles.meta}>{m.checkedIn ? 'Here' : m.noShow ? 'Did not come' : 'Not marked yet'}</Text>
                </View>
                <Pressable
                  disabled={!started || busy !== null}
                  onPress={() => void act(`came-${m.userId}`, `/sparks/${id}/members/${m.userId}/came`)}
                  accessibilityRole="button"
                  style={[styles.pill, m.checkedIn && styles.pillOn, (!started || busy !== null) && styles.disabled]}
                >
                  <Text style={[styles.pillText, m.checkedIn && styles.pillTextOn]}>Here</Text>
                </Pressable>
                {ended && !m.checkedIn && (
                  <Pressable
                    disabled={busy !== null}
                    onPress={() => void act(`noshow-${m.userId}`, `/sparks/${id}/members/${m.userId}/no-show`)}
                    accessibilityRole="button"
                    style={[styles.pill, m.noShow && styles.pillWarn]}
                  >
                    <Text style={[styles.pillText, m.noShow && styles.pillTextOn]}>No-show</Text>
                  </Pressable>
                )}
              </View>
            ))
          ))}

        {tab === 'requests' &&
          (requests.length === 0 ? (
            <Text style={styles.empty}>No one is asking to join right now.</Text>
          ) : (
            requests.map((m) => (
              <View key={m.userId} style={styles.row}>
                <View style={styles.rowText}>
                  <Text style={styles.name}>{m.displayName ?? 'Someone'}</Text>
                  <Text style={styles.meta}>Asked to join</Text>
                </View>
                <Pressable disabled={busy !== null} onPress={() => void act(`accept-${m.userId}`, `/sparks/${id}/requests/${m.userId}/accept`)} accessibilityRole="button" style={[styles.pill, styles.pillOn]}>
                  <Text style={[styles.pillText, styles.pillTextOn]}>Accept</Text>
                </Pressable>
                <Pressable disabled={busy !== null} onPress={() => void act(`decline-${m.userId}`, `/sparks/${id}/requests/${m.userId}/decline`)} accessibilityRole="button" style={styles.pill}>
                  <Text style={styles.pillText}>Decline</Text>
                </Pressable>
              </View>
            ))
          ))}

        {tab === 'replies' &&
          (replies.length === 0 ? (
            <Text style={styles.empty}>No replies yet. Replies to your invitation card show up here.</Text>
          ) : (
            replies.map((r) => (
              <View key={r.id} style={styles.row}>
                <View style={styles.rowText}>
                  <Text style={styles.name}>{r.name}</Text>
                  <Text style={styles.meta}>{ANSWER_LABEL[r.answer]}</Text>
                </View>
              </View>
            ))
          ))}
      </ScrollView>
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  tabs: { flexDirection: 'row', gap: space.sm, paddingHorizontal: space.lg, paddingBottom: space.md },
  tab: { flex: 1, height: 38, borderRadius: radius.pill, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  tabOn: { backgroundColor: colors.primary },
  tabText: { fontSize: 13, fontWeight: '700', color: colors.ink },
  tabTextOn: { color: colors.onPrimary },
  list: { paddingHorizontal: space.lg, paddingBottom: space.xl, gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.md },
  rowText: { flex: 1, gap: 2 },
  name: { fontSize: 16, fontWeight: '700', color: colors.ink },
  meta: { fontSize: 13, color: colors.muted },
  pill: { height: 34, paddingHorizontal: 12, borderRadius: radius.pill, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  pillOn: { backgroundColor: colors.primary },
  pillWarn: { backgroundColor: colors.danger },
  pillText: { fontSize: 13, fontWeight: '700', color: colors.ink },
  pillTextOn: { color: colors.onPrimary },
  disabled: { opacity: 0.4 },
  empty: { fontSize: 15, color: colors.muted, textAlign: 'center', marginTop: space.xl, lineHeight: 21 },
}));
