import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { api, ApiError } from '../api';
import { ScreenHeader } from '../components/ScreenHeader';
import { colors, radius, space, themedStyles } from '../theme';

type Report = {
  id: string;
  targetType: 'spark' | 'user' | 'message';
  reason: string;
  reasonCode: string | null;
  status: string;
  reportCount: number;
  reporterName: string | null;
  target?: { title?: string; hostName?: string; displayName?: string; body?: string; sparkTitle?: string; authorName?: string; hidden?: boolean; suspended?: boolean; status?: string };
};

const ACTIONS: Record<Report['targetType'], { action: string; label: string }[]> = {
  spark: [{ action: 'cancel_spark', label: 'Cancel Spark' }],
  user: [{ action: 'suspend_user', label: 'Suspend user' }],
  message: [{ action: 'hide_message', label: 'Hide message' }],
};

/** Admin only: open reports, what was reported, and what to do about it. */
export function AdminReportsScreen() {
  const [rows, setRows] = useState<Report[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setRows(await api<Report[]>('/admin/reports?status=open'));
      setError('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load reports');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function run(path: string, body: object | undefined, done: string) {
    setBusy(true);
    try {
      await api(path, { method: 'POST', body });
      Alert.alert(done);
      await load();
    } catch (e) {
      Alert.alert('Could not do that', e instanceof ApiError ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function setStatus(r: Report, status: 'reviewed' | 'dismissed') {
    setBusy(true);
    try {
      await api(`/admin/reports/${r.id}`, { method: 'PATCH', body: { status } });
      await load();
    } catch (e) {
      Alert.alert('Could not update', e instanceof ApiError ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  }

  function describe(r: Report): string {
    const t = r.target ?? {};
    if (r.targetType === 'spark') return `Spark: ${t.title ?? 'Unknown'}${t.status === 'cancelled' ? ' (cancelled)' : ''}`;
    if (r.targetType === 'user') return `Person: ${t.displayName ?? 'Unknown'}${t.suspended ? ' (suspended)' : ''}`;
    return `Message: "${t.body ?? ''}" in ${t.sparkTitle ?? 'a Spark'}`;
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Reports" />
      {rows === null && error === '' ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={rows ?? []}
          keyExtractor={(r) => r.id}
          contentContainerStyle={styles.list}
          ListHeaderComponent={error ? <Text style={styles.error}>{error}</Text> : undefined}
          ListEmptyComponent={error ? undefined : <Text style={styles.empty}>No open reports. Nice work.</Text>}
          renderItem={({ item }) => (
            <View style={styles.card}>
              <Text style={styles.kicker}>{item.targetType.toUpperCase()} · {item.reportCount} {item.reportCount === 1 ? 'report' : 'reports'}</Text>
              <Text style={styles.title}>{describe(item)}</Text>
              <Text style={styles.reason}>{item.reason || item.reasonCode || 'No reason given'}</Text>
              <Text style={styles.meta}>Reported by {item.reporterName ?? 'someone'}</Text>
              <View style={styles.actions}>
                {ACTIONS[item.targetType].map((a) => (
                  <Pressable key={a.action} disabled={busy} onPress={() => run(`/admin/reports/${item.id}/action`, { action: a.action }, `${a.label} done`)} accessibilityRole="button" style={[styles.btn, styles.btnDanger]}>
                    <Text style={styles.btnDangerText}>{a.label}</Text>
                  </Pressable>
                ))}
                <Pressable disabled={busy} onPress={() => setStatus(item, 'dismissed')} accessibilityRole="button" style={[styles.btn, styles.btnQuiet]}>
                  <Text style={styles.btnQuietText}>Dismiss</Text>
                </Pressable>
                <Pressable disabled={busy} onPress={() => setStatus(item, 'reviewed')} accessibilityRole="button" style={[styles.btn, styles.btnQuiet]}>
                  <Text style={styles.btnQuietText}>Mark reviewed</Text>
                </Pressable>
              </View>
            </View>
          )}
        />
      )}
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { padding: space.xl, gap: space.md, paddingBottom: 40 },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, gap: 6 },
  kicker: { fontSize: 12, fontWeight: '700', color: colors.primary, letterSpacing: 0.5 },
  title: { fontSize: 16, fontWeight: '700', color: colors.ink },
  reason: { fontSize: 14, color: colors.inkSoft },
  meta: { fontSize: 13, color: colors.muted },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.sm },
  btn: { paddingHorizontal: 14, height: 36, borderRadius: radius.pill, justifyContent: 'center' },
  btnDanger: { backgroundColor: '#FBE9E7' },
  btnDangerText: { color: colors.danger, fontSize: 13, fontWeight: '700' },
  btnQuiet: { backgroundColor: colors.chip },
  btnQuietText: { color: colors.ink, fontSize: 13, fontWeight: '700' },
  empty: { color: colors.muted, textAlign: 'center', marginTop: 60, fontSize: 15 },
  error: { color: colors.danger, fontSize: 14, marginBottom: space.sm },
}));
