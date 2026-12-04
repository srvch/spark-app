import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { api, ApiError } from '../api';
import { CATEGORY_IMAGE } from '../categoryImages';
import { CATEGORY_LABEL, type Category } from '../config';
import { ScreenHeader } from '../components/ScreenHeader';
import { ConfirmSheet } from '../components/ConfirmSheet';
import { formatWhen } from '../components/SparkCard';
import type { RootProps, RootStackParamList } from '../navigation';
import { colors, radius, space, themedStyles } from '../theme';
import type { BlockedPerson, ChatMember, SparkDetail } from '../types';

/** Chat info: the Spark at a glance, the people in it, and what you can do about each person. */
export function ChatInfoScreen({ route }: RootProps<'ChatInfo'>) {
  const { id } = route.params;
  const nav = useNavigation<NavigationProp<RootStackParamList>>();
  const [spark, setSpark] = useState<SparkDetail | null>(null);
  const [members, setMembers] = useState<ChatMember[]>([]);
  const [blocked, setBlocked] = useState<Set<string>>(new Set());
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<'cancel' | 'leave' | null>(null);
  const [blockTarget, setBlockTarget] = useState<ChatMember | null>(null);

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

  /** Actions on one person. What appears depends on who is asking. */
  function onMember(m: ChatMember) {
    if (m.isMe) return;
    const name = m.displayName ?? 'this person';
    const isBlocked = blocked.has(m.userId);
    const buttons: { text: string; style?: 'cancel' | 'destructive'; onPress?: () => void }[] = [];
    buttons.push(
      isBlocked
        ? { text: 'Unblock', onPress: () => void run(() => api(`/blocks/${m.userId}`, { method: 'DELETE' }), `${name} is unblocked`) }
        : {
            text: 'Block',
            style: 'destructive',
            onPress: () => setBlockTarget(m),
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
    buttons.splice(0, 0, { text: 'View profile', onPress: () => nav.navigate('HostProfile', { id: m.userId, name: m.displayName ?? undefined }) });
    buttons.push({ text: 'Cancel', style: 'cancel' });
    Alert.alert(name, undefined, buttons);
  }

  function leaveOrCancel() {
    setConfirm(isHost ? 'cancel' : 'leave');
  }

  function doLeaveOrCancel() {
    const kind = confirm;
    setConfirm(null);
    if (kind === 'cancel') void run(() => api(`/sparks/${id}/cancel`, { method: 'POST' }), 'Spark cancelled');
    if (kind === 'leave') void run(() => api(`/sparks/${id}/leave`, { method: 'POST' }), 'You left the Spark');
  }

  if (!spark) {
    return (
      <View style={styles.screen}>
        <ScreenHeader title="Chat info" />
        <View style={styles.center}>{error ? <Text style={styles.error}>{error}</Text> : <ActivityIndicator color={colors.primary} />}</View>
      </View>
    );
  }

  const category = spark.category as Category;
  const left = Math.max(0, spark.capacity - spark.joinedCount);

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Chat info" />
      <ConfirmSheet
        visible={confirm !== null}
        title={confirm === 'cancel' ? 'Cancel this Spark?' : 'Leave this Spark?'}
        message={confirm === 'cancel' ? 'Everyone joined will be told it is cancelled.' : 'You can join again later if there is a spot.'}
        confirmLabel={confirm === 'cancel' ? 'Cancel Spark' : 'Leave'}
        cancelLabel={confirm === 'cancel' ? 'Keep it' : 'Stay'}
        destructive
        onConfirm={doLeaveOrCancel}
        onCancel={() => setConfirm(null)}
      />
      <ConfirmSheet
        visible={blockTarget !== null}
        title={`Block ${blockTarget?.displayName ?? 'this person'}?`}
        message="You won't see their messages. You can unblock later."
        confirmLabel="Block"
        destructive
        onConfirm={() => {
          const t = blockTarget;
          setBlockTarget(null);
          if (t) void run(() => api('/blocks', { method: 'POST', body: { userId: t.userId } }), '');
        }}
        onCancel={() => setBlockTarget(null)}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Hero: the Spark at a glance */}
        <View style={styles.hero}>
          <View style={styles.heroTop}>
            <View style={styles.heroArt}>
              <Image source={CATEGORY_IMAGE[category]} style={styles.heroImage} resizeMode="contain" />
            </View>
            <View style={styles.heroText}>
              <Text style={styles.kicker}>{(CATEGORY_LABEL[category] ?? spark.category).toUpperCase()}</Text>
              <Text style={styles.title}>{spark.title}</Text>
            </View>
          </View>
          <View style={styles.metaRow}>
            <Ionicons name="time-outline" size={15} color={colors.muted} />
            <Text style={styles.meta}>{formatWhen(spark.startsAt)}</Text>
          </View>
          <View style={styles.metaRow}>
            <Ionicons name="location-outline" size={15} color={colors.muted} />
            <Text style={styles.meta}>{spark.areaLabel}</Text>
          </View>
        </View>

        {/* Stats */}
        <View style={styles.stats}>
          <Stat label="In chat" value={members.length} />
          <View style={styles.statDivider} />
          <Stat label="Spots left" value={left} accent />
          <View style={styles.statDivider} />
          <Stat label="Capacity" value={spark.capacity} />
        </View>

        {/* Details the members can see */}
        {(spark.venueText || spark.address || spark.description) && (
          <View style={styles.card}>
            {spark.venueText ? <Detail label="Venue" sub="Shown to members" value={spark.venueText} first /> : null}
            {spark.address ? <Detail label="Address" value={spark.address} /> : null}
            {spark.description ? <Detail label="Note" value={spark.description} /> : null}
          </View>
        )}

        {/* People */}
        <Text style={styles.sectionLabel}>People · {members.length}</Text>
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
                style={({ pressed }) => [styles.member, i > 0 && styles.divider, pressed && !m.isMe && styles.pressed]}
              >
                <View style={[styles.avatar, isBlocked && styles.avatarMuted]}>
                  <Text style={styles.avatarText}>{(m.displayName ?? '?').slice(0, 1).toUpperCase()}</Text>
                </View>
                <View style={styles.memberText}>
                  <Text style={[styles.memberName, isBlocked && styles.muted]} numberOfLines={1}>
                    {m.isMe ? 'You' : m.displayName ?? 'Someone'}
                  </Text>
                  <View style={styles.badges}>
                    {m.isHost && <Badge label="Host" tone="solid" />}
                    {!m.isHost && m.isAdmin && <Badge label="Admin" tone="dark" />}
                    {m.verified && <Badge label="Verified" tone="soft" />}
                    {m.checkedIn && <Badge label="Checked in" tone="soft" />}
                    {isBlocked && <Badge label="Blocked" tone="grey" />}
                  </View>
                </View>
                {!m.isMe && <Ionicons name="chevron-forward" size={18} color={colors.faint} />}
              </Pressable>
            );
          })}
        </View>

        {error !== '' && <Text style={styles.error}>{error}</Text>}

        {/* Leave or cancel */}
        <Pressable onPress={leaveOrCancel} disabled={busy} accessibilityRole="button" style={({ pressed }) => [styles.dangerBtn, pressed && styles.pressed]}>
          <Text style={styles.dangerText}>{isHost ? 'Cancel Spark' : 'Leave Spark'}</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

function Stat({ label, value, accent }: { label: string; value: number; accent?: boolean }) {
  return (
    <View style={styles.stat}>
      <Text style={[styles.statValue, accent && styles.statAccent]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function Detail({ label, value, sub, first }: { label: string; value: string; sub?: string; first?: boolean }) {
  return (
    <View style={[styles.detail, !first && styles.divider]}>
      <Text style={styles.detailLabel}>
        {label}
        {sub ? <Text style={styles.detailSub}>{`  ·  ${sub}`}</Text> : null}
      </Text>
      <Text style={styles.detailValue}>{value}</Text>
    </View>
  );
}

function Badge({ label, tone }: { label: string; tone: 'solid' | 'dark' | 'soft' | 'grey' }) {
  return (
    <Text
      style={[
        styles.badge,
        tone === 'solid' && styles.badgeSolid,
        tone === 'dark' && styles.badgeDark,
        tone === 'soft' && styles.badgeSoft,
        tone === 'grey' && styles.badgeGrey,
      ]}
    >
      {label}
    </Text>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  content: { paddingHorizontal: space.lg, paddingBottom: 60, gap: space.md },
  pressed: { opacity: 0.85 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },

  hero: { backgroundColor: colors.surface, borderRadius: 24, padding: space.lg, gap: 8 },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  heroArt: { width: 64, height: 64, borderRadius: 20, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  heroImage: { width: 42, height: 42 },
  heroText: { flex: 1, gap: 2 },
  kicker: { fontSize: 12, fontWeight: '700', letterSpacing: 0.6, color: colors.primary },
  title: { fontSize: 20, fontWeight: '800', letterSpacing: -0.4, lineHeight: 24, color: colors.ink },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  meta: { fontSize: 14, color: colors.muted },

  stats: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderRadius: 22, paddingVertical: space.md },
  stat: { flex: 1, alignItems: 'center', gap: 2 },
  statValue: { fontSize: 20, fontWeight: '800', color: colors.ink },
  statAccent: { color: colors.primary },
  statLabel: { fontSize: 12, fontWeight: '600', color: colors.muted },
  statDivider: { width: StyleSheet.hairlineWidth, height: 28, backgroundColor: colors.border },

  card: { backgroundColor: colors.surface, borderRadius: 22, paddingHorizontal: space.lg },
  detail: { paddingVertical: 14, gap: 4 },
  detailLabel: { fontSize: 12, fontWeight: '700', letterSpacing: 0.5, color: colors.muted, textTransform: 'uppercase' },
  detailSub: { fontSize: 12, fontWeight: '600', color: colors.faint, textTransform: 'none', letterSpacing: 0 },
  detailValue: { fontSize: 15, color: colors.ink, lineHeight: 21 },

  sectionLabel: { fontSize: 12, fontWeight: '700', letterSpacing: 0.5, color: colors.muted, textTransform: 'uppercase', marginTop: space.sm, marginLeft: 4 },
  member: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  avatarMuted: { backgroundColor: colors.chip },
  avatarText: { color: colors.primary, fontSize: 16, fontWeight: '800' },
  memberText: { flex: 1, gap: 5 },
  memberName: { fontSize: 16, fontWeight: '700', color: colors.ink },
  muted: { color: colors.muted },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  badge: { fontSize: 12, fontWeight: '700', paddingHorizontal: 9, paddingVertical: 3, borderRadius: radius.pill, overflow: 'hidden' },
  badgeSolid: { color: colors.onPrimary, backgroundColor: colors.primary },
  badgeDark: { color: colors.onPrimary, backgroundColor: colors.dark },
  badgeSoft: { color: colors.primary, backgroundColor: colors.primarySoft },
  badgeGrey: { color: colors.muted, backgroundColor: colors.chip },

  error: { color: colors.danger, fontSize: 13, marginTop: space.sm, marginLeft: 4 },
  dangerBtn: { height: 52, borderRadius: 22, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', marginTop: space.sm },
  dangerText: { color: colors.danger, fontSize: 16, fontWeight: '700' },
}));
