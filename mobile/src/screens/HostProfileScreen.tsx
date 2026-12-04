import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { api, ApiError } from '../api';
import { ScreenHeader } from '../components/ScreenHeader';
import { ConfirmSheet } from '../components/ConfirmSheet';
import { SparkCard } from '../components/SparkCard';
import type { RootProps, RootStackParamList } from '../navigation';
import { colors, radius, space, themedStyles } from '../theme';
import type { SparkSummary } from '../types';

type PublicProfile = {
  id: string;
  displayName: string | null;
  bio: string | null;
  verified: boolean;
  joinedAt: string;
  hostedCount: number;
  attendedCount: number;
  reliability: { attended: number; noShows: number };
  trust?: { phoneVerified: boolean; hasPhoto: boolean; adultConfirmed: boolean; hostRating: { average: number; count: number } | null };
  followerCount: number;
  iFollow: boolean;
  upcoming: SparkSummary[];
  badges?: { key: string; label: string }[];
  prompts?: { key: string; label: string; answer: string }[];
};

/** A host's public profile: who they are, how reliable they are, and what they're hosting next. */
export function HostProfileScreen({ route }: RootProps<'HostProfile'>) {
  const nav = useNavigation<NavigationProp<RootStackParamList>>();
  const { id, name } = route.params;
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [blockOpen, setBlockOpen] = useState(false);

  async function load() {
    try {
      setProfile(await api<PublicProfile>(`/users/${id}`));
      setError('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load this profile');
    }
  }

  useEffect(() => {
    void load();
  }, [id]);

  async function toggleFollow() {
    if (!profile) return;
    setBusy(true);
    try {
      if (profile.iFollow) await api(`/follows/host/${id}`, { method: 'DELETE' });
      else await api('/follows', { method: 'POST', body: { kind: 'host', target: id } });
      await load();
    } catch (e) {
      Alert.alert('Could not update', e instanceof ApiError ? e.message : 'Try again in a moment.');
    } finally {
      setBusy(false);
    }
  }

  function blockHost() {
    setBlockOpen(true);
  }

  function doBlock() {
    setBlockOpen(false);
    void api('/blocks', { method: 'POST', body: { userId: id } })
      .then(() => nav.goBack())
      .catch((e) => Alert.alert('Could not block', e instanceof ApiError ? e.message : 'Try again in a moment.'));
  }

  if (!profile) {
    return (
      <View style={styles.screen}>
        <ScreenHeader title={name ?? 'Host'} />
        <View style={styles.center}>{error ? <Text style={styles.error}>{error}</Text> : <ActivityIndicator color={colors.primary} />}</View>
      </View>
    );
  }

  const initial = (profile.displayName ?? '?').slice(0, 1).toUpperCase();
  const since = new Date(profile.joinedAt).toLocaleDateString([], { month: 'short', year: 'numeric' });
  const total = profile.reliability.attended + profile.reliability.noShows;
  const reliable = total === 0 ? 'New host' : `${Math.round((profile.reliability.attended / total) * 100)}% show up`;

  return (
    <View style={styles.screen}>
      <ScreenHeader title={profile.displayName ?? 'Host'} />
      <ConfirmSheet
        visible={blockOpen}
        title={`Block ${profile.displayName ?? 'this host'}?`}
        message="You won't see their Sparks or messages. You can unblock later from Chat info."
        confirmLabel="Block"
        destructive
        onConfirm={doBlock}
        onCancel={() => setBlockOpen(false)}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initial}</Text>
          </View>
          <Text style={styles.name}>{profile.displayName ?? 'Host'}</Text>
          <View style={styles.badges}>
            {profile.verified && (
              <View style={styles.verified}>
                <Ionicons name="checkmark-circle" size={14} color={colors.primary} />
                <Text style={styles.verifiedText}>Verified</Text>
              </View>
            )}
            <Text style={styles.since}>Member since {since}</Text>
          </View>
          {profile.bio ? <Text style={styles.bio}>{profile.bio}</Text> : null}
          {profile.trust && (
            <View style={styles.trustCard}>
              <Text style={styles.trustTitle}>Trust</Text>
              <TrustRow ok={profile.trust.phoneVerified} label="Phone verified" />
              <TrustRow ok={profile.trust.hasPhoto} label="Photo added" />
              <TrustRow ok={profile.trust.adultConfirmed} label="Confirmed 18 or older" />
              <TrustRow ok={profile.trust.hostRating !== null} label={profile.trust.hostRating ? `Rated ${profile.trust.hostRating.average.toFixed(1)} ★ by ${profile.trust.hostRating.count} ${profile.trust.hostRating.count === 1 ? 'person' : 'people'} who came` : 'No ratings as a host yet'} />
            </View>
          )}
          {profile.badges && profile.badges.length > 0 && (
            <View style={styles.badgeRow}>
              {profile.badges.map((b) => (
                <View key={b.key} style={styles.badge}>
                  <Text style={styles.badgeText}>{b.label}</Text>
                </View>
              ))}
            </View>
          )}
        </View>

        {profile.prompts && profile.prompts.length > 0 && (
          <View style={styles.card}>
            {profile.prompts.map((p, i) => (
              <View key={p.key} style={[styles.promptRow, i > 0 && styles.promptDivider]}>
                <Text style={styles.promptLabel}>{p.label}</Text>
                <Text style={styles.promptAnswer}>{p.answer}</Text>
              </View>
            ))}
          </View>
        )}

        <View style={styles.stats}>
          <Stat label="Hosted" value={profile.hostedCount} />
          <View style={styles.divider} />
          <Stat label="Attended" value={profile.attendedCount} />
          <View style={styles.divider} />
          <Stat label="Followers" value={profile.followerCount} />
        </View>

        <View style={styles.card}>
          <Row label="Reliability" value={reliable} />
          <Row label="No-shows" value={`${profile.reliability.noShows}`} />
        </View>

        <View style={styles.actions}>
          <Pressable onPress={toggleFollow} disabled={busy} accessibilityRole="button" style={[styles.actionBtn, profile.iFollow ? styles.actionQuiet : styles.actionPrimary]}>
            <Text style={[styles.actionText, !profile.iFollow && styles.actionTextOn]}>{profile.iFollow ? 'Following' : 'Follow'}</Text>
          </Pressable>
          <Pressable onPress={blockHost} accessibilityRole="button" style={[styles.actionBtn, styles.actionQuiet]}>
            <Text style={[styles.actionText, styles.danger]}>Block</Text>
          </Pressable>
        </View>

        <Text style={styles.sectionLabel}>Upcoming Sparks</Text>
        {profile.upcoming.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.empty}>No upcoming Sparks from {profile.displayName ?? 'this host'}.</Text>
          </View>
        ) : (
          profile.upcoming.map((s) => (
            <SparkCard key={s.id} spark={s} onPress={() => nav.navigate('Spark', { id: s.id, title: s.title })} />
          ))
        )}
        {error !== '' && <Text style={styles.error}>{error}</Text>}
      </ScrollView>
    </View>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

/** One check in the trust card. */
function TrustRow({ ok, label }: { ok: boolean; label: string }) {
  return (
    <View style={styles.trustRow}>
      <Ionicons name={ok ? 'checkmark-circle' : 'ellipse-outline'} size={18} color={ok ? colors.primary : colors.faint} />
      <Text style={[styles.trustLabel, !ok && styles.trustLabelOff]}>{label}</Text>
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  trustCard: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, gap: space.sm, marginTop: space.md },
  trustTitle: { fontSize: 13, fontWeight: '800', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.4 },
  trustRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  trustLabel: { flex: 1, fontSize: 15, color: colors.ink },
  trustLabelOff: { color: colors.muted },
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  content: { paddingHorizontal: space.lg, paddingBottom: 60, gap: space.md },
  hero: { backgroundColor: colors.surface, borderRadius: 24, padding: space.xl, alignItems: 'center', gap: 6 },
  avatar: { width: 84, height: 84, borderRadius: 42, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: colors.onPrimary, fontSize: 32, fontWeight: '800' },
  name: { fontSize: 22, fontWeight: '800', color: colors.ink, letterSpacing: -0.4, marginTop: space.sm },
  badges: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap', justifyContent: 'center' },
  verified: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.primarySoft, borderRadius: radius.pill, paddingHorizontal: 10, height: 24 },
  verifiedText: { fontSize: 12, fontWeight: '700', color: colors.primary },
  since: { fontSize: 13, color: colors.muted },
  bio: { fontSize: 14, color: colors.inkSoft, textAlign: 'center', lineHeight: 20, marginTop: 4 },
  stats: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderRadius: 22, paddingVertical: space.md },
  stat: { flex: 1, alignItems: 'center', gap: 2 },
  statValue: { fontSize: 20, fontWeight: '800', color: colors.ink },
  statLabel: { fontSize: 12, fontWeight: '600', color: colors.muted },
  divider: { width: StyleSheet.hairlineWidth, height: 28, backgroundColor: colors.border },
  card: { backgroundColor: colors.surface, borderRadius: 22, paddingHorizontal: space.lg },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  rowLabel: { fontSize: 15, color: colors.muted },
  rowValue: { fontSize: 15, fontWeight: '700', color: colors.ink },
  actions: { flexDirection: 'row', gap: space.sm },
  actionBtn: { flex: 1, height: 48, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  actionPrimary: { backgroundColor: colors.primary },
  actionQuiet: { backgroundColor: colors.surface },
  actionText: { fontSize: 15, fontWeight: '700', color: colors.ink },
  actionTextOn: { color: colors.onPrimary },
  danger: { color: colors.danger },
  sectionLabel: { fontSize: 12, fontWeight: '700', letterSpacing: 0.5, color: colors.muted, textTransform: 'uppercase', marginTop: space.sm, marginLeft: 4 },
  empty: { fontSize: 14, color: colors.muted, paddingVertical: 16 },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, justifyContent: 'center', marginTop: space.sm },
  badge: { backgroundColor: colors.primarySoft, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 5 },
  badgeText: { color: colors.primary, fontSize: 12, fontWeight: '700' },
  promptRow: { paddingVertical: 12, gap: 4 },
  promptDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  promptLabel: { fontSize: 12, fontWeight: '700', color: colors.muted },
  promptAnswer: { fontSize: 15, color: colors.ink, lineHeight: 21 },
  error: { color: colors.danger, fontSize: 13, marginLeft: 4 },
}));