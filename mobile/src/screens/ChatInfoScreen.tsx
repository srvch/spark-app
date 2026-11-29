import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api, ApiError } from '../api';
import { useSession } from '../session';
import type { RootProps } from '../navigation';
import { colors, radius, space } from '../theme';
import type { BlockedPerson, ChatMember, SparkDetail } from '../types';
import { ScreenHeader } from '../components/ScreenHeader';

/** Chat info: the Spark's details, the members with their roles, and what the viewer can do to each person. */
export function ChatInfoScreen({ route, navigation }: RootProps<'ChatInfo'>) {
  const { id } = route.params;
  const { me } = useSession();
  const [spark, setSpark] = useState<SparkDetail | null>(null);
  const [members, setMembers] = useState<ChatMember[]>([]);
  const [blocked, setBlocked] = useState<Set<string>>(new Set());
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const role = spark?.myRole ?? null;
  const isHost = role === 'host';
  const canModerate = isHost || role === 'admin';

  const load = useCallback(async () => {
    try {
      const [d, m, b] = await Promise.all([
        api<SparkDetail>(`/sparks/${id}`),
        api<{ members: ChatMember[] }>(`/sparks/${id}/chat/members`),
        api<{ blocked: BlockedPerson[] }>('/blocks'),
      ]);
      setSpark(d);
      setMembers(m.members);
      setBlocked(new Set(b.blocked.map((p) => p.userId)));
      setError('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load chat info');
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  /** Host first, then admins, then everyone else by name. */
  const sorted = [...members].sort((a, b) => {
    const rank = (x: ChatMember) => (x.isHost ? 0 : x.isAdmin ? 1 : 2);
    return rank(a) - rank(b) || (a.displayName ?? '').localeCompare(b.displayName ?? '');
  });

  async function run(action: () => Promise<unknown>, done: string) {
    setBusy(true);
    try {
      await action();
      await load();
      if (done) Alert.alert(done);
    } catch (e) {
      Alert.alert('Could not do that', e instanceof ApiError ? e.message : 'Try again in a moment.');
    } finally {
      setBusy(false);
    }
  }

  /** Actions on one member. What appears depends on who is asking. */
  function onMember(m: ChatMember) {
    if (m.isMe) return;
    const buttons: { text: string; style?: 'cancel' | 'destructive'; onPress?: () => void }[] = [];
    const isBlocked = blocked.has(m.userId);
    buttons.push(
      isBlocked
        ? { text: 'Unblock', onPress: () => void run(() => api(`/blocks/${m.userId}`, { method: 'DELETE' }), `${m.displayName ?? 'They'} is unblocked`) }
        : {
            text: 'Block',
            style: 'destructive',
            onPress: () =>
              Alert.alert(`Block ${m.displayName ?? 'this person'}?`, "You won't see their messages. You can unblock later.", [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Block', style: 'destructive', onPress: () => void run(() => api('/blocks', { method: 'POST', body: { userId: m.userId } }), '') },
              ]),
          },
    );
    if (isHost && !m.isHost) {
      buttons.push(
        m.isAdmin
          ? { text: 'Remove admin', onPress: () => void run(() => api(`/sparks/${id}/admins/${m.userId}`, { method: 'DELETE' }), 'Admin removed') }
          : { text: 'Make admin', onPress: () => void run(() => api(`/sparks/${id}/admins/${m.userId}`, { method: 'POST' }), 'Made admin') },
      );
    }
    if (canModerate && !m.isHost && !(m.isAdmin && !isHost)) {
      buttons.push({
        text: 'Remove from Spark',
        style: 'destructive',
        onPress: () => void run(() => api(`/sparks/${id}/members/${m.userId}`, { method: 'DELETE' }), 'Removed'),
      });
    }
    buttons.push({
      text: 'Report',
      onPress: () =>
        void api('/reports', { method: 'POST', body: { targetType: 'user', targetId: m.userId, reasonCode: 'other', reason: 'Reported from chat info' } })
          .then(() => Alert.alert('Thanks', 'We will review this.'))
          .catch(() => Alert.alert('Could not report', 'Try again in a moment.')),
    });
    buttons.push({ text: 'Cancel', style: 'cancel' });
    Alert.alert(m.displayName ?? 'Member', undefined, buttons);
  }

  function leaveOrCancel() {
    if (isHost) {
      Alert.alert('Cancel this Spark?', 'Everyone joined will be told it is cancelled.', [
        { text: 'Keep it', style: 'cancel' },
        { text: 'Cancel Spark', style: 'destructive', onPress: () => void run(() => api(`/sparks/${id}/cancel`, { method: 'POST' }), 'Spark cancelled') },
      ]);
    } else {
      Alert.alert('Leave this Spark?', 'You can join again later if there is a spot.', [
        { text: 'Stay', style: 'cancel' },
        { text: 'Leave', style: 'destructive', onPress: () => void run(() => api(`/sparks/${id}/leave`, { method: 'POST' }), 'You left the Spark') },
      ]);
    }
  }

  if (!spark) {
    return (
      <View style={styles.screen}>
        <ScreenHeader title="Chat info" />
        <View style={styles.center}>
          {error ? <Text style={styles.error}>{error}</Text> : <ActivityIndicator color={colors.primary} />}
        </View>
      </View>
    );
  }

  const when = new Date(spark.startsAt).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

  return (
    <View style={styles.screen}>
    <ScreenHeader title="Chat info" />
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <Text style={styles.title}>{spark.title}</Text>
        <Text style={styles.meta}>{when}</Text>
        <Text style={styles.meta}>{spark.areaLabel}</Text>
        {spark.venueText && (
          <Row label="Venue" value={spark.venueText} hint="Shown to members" />
        )}
        {spark.address ? <Row label="Address" value={spark.address} /> : null}
        {spark.description ? <Row label="Note" value={spark.description} /> : null}
      </View>

      <Text style={styles.label}>{members.length} {members.length === 1 ? 'member' : 'members'}</Text>
      <View style={styles.card}>
        {sorted.map((m, i) => {
          const isBlocked = blocked.has(m.userId);
          return (
            <Pressable
              key={m.userId}
              onPress={() => onMember(m)}
              disabled={m.isMe || busy}
              accessibilityRole="button"
              accessibilityLabel={`${m.displayName ?? 'Member'}${m.isHost ? ', host' : m.isAdmin ? ', admin' : ''}`}
              style={[styles.member, i > 0 && styles.memberBorder]}
            >
              <View style={[styles.avatar, isBlocked && styles.avatarMuted]}>
                <Text style={styles.avatarText}>{(m.displayName ?? '?').slice(0, 1).toUpperCase()}</Text>
              </View>
              <View style={styles.memberText}>
                <Text style={[styles.memberName, isBlocked && styles.muted]} numberOfLines={1}>
                  {m.isMe ? 'You' : m.displayName ?? 'Someone'}
                </Text>
                <View style={styles.badges}>
                  {m.isHost && <Badge label="Host" tone="primary" />}
                  {!m.isHost && m.isAdmin && <Badge label="Admin" tone="dark" />}
                  {m.verified && <Badge label="Verified" tone="soft" />}
                  {m.checkedIn && <Badge label="Checked in" tone="soft" />}
                  {isBlocked && <Badge label="Blocked" tone="grey" />}
                </View>
              </View>
              {!m.isMe && <Text style={styles.chev}>›</Text>}
            </Pressable>
          );
        })}
      </View>

      {error !== '' && <Text style={styles.error}>{error}</Text>}

      {(role === 'host' || role === 'admin' || role === 'member') && (
        <Pressable onPress={leaveOrCancel} disabled={busy} accessibilityRole="button" style={({ pressed }) => [styles.leave, pressed && styles.pressed]}>
          <Text style={styles.leaveText}>{isHost ? 'Cancel Spark' : 'Leave Spark'}</Text>
        </Pressable>
      )}
      <Text style={styles.footnote}>{me ? '' : ''}</Text>
    </ScrollView>
    </View>
  );
}

function Row({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}{hint ? ` · ${hint}` : ''}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

function Badge({ label, tone }: { label: string; tone: 'primary' | 'dark' | 'soft' | 'grey' }) {
  return (
    <Text
      style={[
        styles.badge,
        tone === 'primary' && styles.badgePrimary,
        tone === 'dark' && styles.badgeDark,
        tone === 'soft' && styles.badgeSoft,
        tone === 'grey' && styles.badgeGrey,
      ]}
    >
      {label}
    </Text>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  scroll: { flex: 1 },
  content: { padding: space.lg, gap: space.sm, paddingBottom: 60 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg, padding: space.xl },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, gap: space.sm },
  title: { fontSize: 24, fontWeight: '800', color: colors.ink, letterSpacing: -0.5 },
  meta: { fontSize: 14, color: colors.muted },
  row: { gap: 2, marginTop: space.sm },
  rowLabel: { fontSize: 12, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.4 },
  rowValue: { fontSize: 15, color: colors.ink, lineHeight: 21 },
  label: { fontSize: 12, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.4, marginTop: space.md, marginLeft: 4 },
  member: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  memberBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  avatarMuted: { backgroundColor: colors.chip },
  avatarText: { color: colors.primary, fontSize: 16, fontWeight: '800' },
  memberText: { flex: 1, gap: 4 },
  memberName: { fontSize: 16, fontWeight: '700', color: colors.ink },
  muted: { color: colors.muted },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  badge: { fontSize: 11, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill, overflow: 'hidden' },
  badgePrimary: { color: colors.onPrimary, backgroundColor: colors.primary },
  badgeDark: { color: colors.onPrimary, backgroundColor: colors.dark },
  badgeSoft: { color: colors.primary, backgroundColor: colors.primarySoft },
  badgeGrey: { color: colors.muted, backgroundColor: colors.chip },
  chev: { fontSize: 22, color: colors.faint },
  error: { color: colors.danger, fontSize: 13, marginTop: space.sm },
  leave: { height: 52, borderRadius: radius.lg, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', marginTop: space.lg },
  leaveText: { color: colors.danger, fontSize: 16, fontWeight: '700' },
  footnote: { fontSize: 12, color: colors.muted, textAlign: 'center' },
  pressed: { transform: [{ scale: 0.98 }] },
});
