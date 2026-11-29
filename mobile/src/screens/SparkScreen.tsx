import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api, ApiError } from '../api';
import { CATEGORY_LABEL, type Category } from '../config';
import { CATEGORY_IMAGE } from '../categoryImages';
import type { RootProps } from '../navigation';
import { colors, radius, space } from '../theme';
import type { ChatMember, SparkDetail } from '../types';
import { formatWhen } from '../components/SparkCard';
import { BackButton } from '../components/BackButton';

const REPORT_REASONS = [
  { label: 'Spam or scam', code: 'spam' },
  { label: 'Feels unsafe', code: 'unsafe' },
  { label: 'Harassment or abuse', code: 'harassment' },
  { label: 'Something else', code: 'other' },
] as const;

/** "Starts in 1 h", "Starts in 25 min", or nothing once it has started. */
export function startsIn(iso: string, now = new Date()): string | null {
  const mins = Math.round((new Date(iso).getTime() - now.getTime()) / 60_000);
  if (mins <= 0) return null;
  if (mins < 60) return `Starts in ${mins} min`;
  if (mins < 24 * 60) return `Starts in ${Math.round(mins / 60)} h`;
  return null;
}

/** The one status pill in the hero: Cancelled, Ended, Full, Today, or the countdown. */
export function statusPill(spark: Pick<SparkDetail, 'status' | 'startsAt' | 'endsAt' | 'joinedCount' | 'capacity'>, now = new Date()): string | null {
  if (spark.status === 'cancelled') return 'Cancelled';
  if (new Date(spark.endsAt).getTime() <= now.getTime()) return 'Ended';
  if (spark.joinedCount >= spark.capacity) return 'Full';
  const soon = startsIn(spark.startsAt, now);
  if (soon) return soon;
  const start = new Date(spark.startsAt);
  if (start.toDateString() === now.toDateString()) return 'Today';
  return null;
}

const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/** "Sunday, 30 November, 4:00 PM to 5:00 PM", as the design shows it. */
export function fullWhen(startsAt: string, endsAt: string): string {
  const day = new Date(startsAt).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
  return `${day}, ${clock(startsAt)} to ${clock(endsAt)}`;
}

/** One Spark, top to bottom as docs/mobile-features-design.md section 4 lays it out. */
export function SparkScreen({ route, navigation }: RootProps<'Spark'>) {
  const { id, justCreated } = route.params;
  const [spark, setSpark] = useState<SparkDetail | null>(null);
  const [members, setMembers] = useState<ChatMember[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [showBanner, setShowBanner] = useState(Boolean(justCreated));

  const load = useCallback(async () => {
    try {
      const d = await api<SparkDetail>(`/sparks/${id}`);
      setSpark(d);
      setError('');
      if (d.myStatus === 'host' || d.myStatus === 'joined') {
        // Members are shown only to people who have joined. Failing here just hides the list.
        api<{ members: ChatMember[] }>(`/sparks/${id}/chat/members`)
          .then((r) => setMembers(r.members))
          .catch(() => setMembers([]));
      } else {
        setMembers([]);
      }
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not open this Spark');
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function join() {
    setBusy(true);
    setNotice('');
    try {
      const res = await api<{ status?: string }>(`/sparks/${id}/join`, { method: 'POST' });
      if (res?.status === 'waitlisted') setNotice("This Spark is full. You're on the waitlist.");
      else if (res?.status === 'requested') setNotice('Request sent. The host will reply.');
      await load();
    } catch (e) {
      setNotice(e instanceof ApiError ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  function leave() {
    Alert.alert('Leave this Spark?', 'You can join again later if there is a spot.', [
      { text: 'Stay', style: 'cancel' },
      {
        text: 'Leave',
        style: 'destructive',
        onPress: () => {
          setBusy(true);
          api(`/sparks/${id}/leave`, { method: 'POST' })
            .then(() => load())
            .catch((e) => setNotice(e instanceof ApiError ? e.message : 'Could not leave'))
            .finally(() => setBusy(false));
        },
      },
    ]);
  }

  function share() {
    if (!spark) return;
    void Share.share({ message: `${spark.title} · ${fullWhen(spark.startsAt, spark.endsAt)} · ${spark.areaLabel}` }).catch(() => undefined);
  }

  function report() {
    Alert.alert('Report this Spark', 'Why are you reporting it?', [
      ...REPORT_REASONS.map((r) => ({
        text: r.label,
        onPress: () =>
          void api('/reports', { method: 'POST', body: { targetType: 'spark', targetId: id, reasonCode: r.code, reason: '' } })
            .then(() => setNotice('Thanks. We will review this Spark.'))
            .catch((e) => setNotice(e instanceof ApiError ? e.message : 'Could not send the report')),
      })),
      { text: 'Cancel', style: 'cancel' as const },
    ]);
  }

  function blockHost() {
    if (!spark) return;
    Alert.alert(`Block ${spark.hostName ?? 'the host'}?`, "You won't see their Sparks or messages. You can unblock them later from Chat info.", [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Block',
        style: 'destructive',
        onPress: () =>
          void api('/blocks', { method: 'POST', body: { userId: spark.hostId } })
            .then(() => setNotice('Blocked. You will not see their Sparks.'))
            .catch((e) => setNotice(e instanceof ApiError ? e.message : 'Could not block')),
      },
    ]);
  }

  if (!spark) {
    return (
      <View style={styles.center}>
        {error ? <Text style={styles.error}>{error}</Text> : <ActivityIndicator color={colors.primary} />}
      </View>
    );
  }

  const category = spark.category as Category;
  const isHost = spark.myStatus === 'host';
  const isMember = spark.myStatus === 'joined' || isHost;
  const isWaiting = spark.myStatus === 'requested' || spark.myStatus === 'waitlisted';
  const ended = new Date(spark.endsAt).getTime() <= Date.now();
  const closed = spark.status === 'cancelled' || ended;
  const left = Math.max(0, spark.capacity - spark.joinedCount);
  const fill = Math.min(1, spark.joinedCount / spark.capacity);
  const pill = statusPill(spark);
  const others = !isHost;
  const roster = members.slice(0, 6);

  return (
    <View style={styles.screen}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <View style={styles.heroDisc}>
            <Image source={CATEGORY_IMAGE[category]} style={styles.heroImage} resizeMode="contain" />
          </View>
          <BackButton style={styles.circleLeft} />
          <Pressable onPress={share} accessibilityRole="button" accessibilityLabel="Share" style={[styles.circle, styles.circleRight]}>
            <Ionicons name="share-outline" size={19} color={colors.ink} />
          </Pressable>
          {pill && (
            <View style={styles.soonPill}>
              <View style={[styles.soonDot, pill === 'Cancelled' || pill === 'Ended' ? styles.soonDotMuted : null]} />
              <Text style={styles.soonText}>{pill}</Text>
            </View>
          )}
        </View>

        <View style={styles.sheet}>
          {showBanner && (
            <View style={styles.banner}>
              <View style={styles.bannerText}>
                <Text style={styles.bannerTitle}>Your Spark is live. Share it.</Text>
                <Text style={styles.bannerSub}>People nearby can find it in Explore.</Text>
              </View>
              <Pressable onPress={share} accessibilityRole="button" style={styles.bannerBtn}>
                <Text style={styles.bannerBtnText}>Share</Text>
              </Pressable>
              <Pressable onPress={() => setShowBanner(false)} accessibilityRole="button" accessibilityLabel="Dismiss" hitSlop={8}>
                <Ionicons name="close" size={18} color={colors.muted} />
              </Pressable>
            </View>
          )}

          <Text style={styles.kicker}>{(CATEGORY_LABEL[category] ?? spark.category).toUpperCase()}</Text>
          <Text style={styles.title}>{spark.title}</Text>
          <View style={styles.placeRow}>
            <Ionicons name="location-outline" size={16} color={colors.muted} />
            <Text style={styles.placeText}>{spark.areaLabel}</Text>
          </View>

          <View style={styles.facts}>
            <Fact label="Starts" value={clock(spark.startsAt)} sub={formatWhen(spark.startsAt)} />
            <View style={styles.factDivider} />
            <Fact label="Length" value={`${Math.round((new Date(spark.endsAt).getTime() - new Date(spark.startsAt).getTime()) / 60_000)} min`} />
            <View style={styles.factDivider} />
            <Fact label="Spots" value={left === 0 ? 'Full' : `${left} left`} accent />
          </View>

          <View style={styles.progressBlock}>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${fill * 100}%` }]} />
            </View>
            <Text style={styles.progressText}>
              {spark.joinedCount} of {spark.capacity} going
            </Text>
          </View>

          <Heading>When and where</Heading>
          <View style={styles.card}>
            <Text style={styles.cardMain}>{fullWhen(spark.startsAt, spark.endsAt)}</Text>
            <Text style={styles.cardSub}>{spark.areaLabel}</Text>
            <View style={styles.divider} />
            <Text style={styles.cardLabel}>Venue</Text>
            {isMember && spark.venueText ? (
              <Text style={styles.cardMain}>{spark.venueText}</Text>
            ) : (
              <View style={styles.locked}>
                <Ionicons name="lock-closed-outline" size={14} color={colors.muted} />
                <Text style={styles.cardSub}>Shown to members after you join</Text>
              </View>
            )}
            {isMember && spark.address ? (
              <>
                <Text style={[styles.cardLabel, styles.gap]}>Address</Text>
                <Text style={styles.cardMain}>{spark.address}</Text>
              </>
            ) : null}
          </View>

          <Heading>Host</Heading>
          <View style={styles.card}>
            <View style={styles.hostRow}>
              <View style={styles.hostAvatar}>
                <Text style={styles.hostInitial}>{(spark.hostName ?? 'H').slice(0, 1).toUpperCase()}</Text>
              </View>
              <View style={styles.hostText}>
                <Text style={styles.cardMain}>{isHost ? "You're hosting this" : spark.hostName ?? 'A neighbour'}</Text>
                <Text style={styles.cardSub}>{isHost ? 'Only you can cancel it' : 'Hosts cancel their Sparks'}</Text>
              </View>
            </View>
          </View>

          {spark.description !== '' && (
            <>
              <Heading>Note</Heading>
              <View style={styles.card}>
                <Text style={styles.noteText}>{spark.description}</Text>
              </View>
            </>
          )}

          <Heading>People</Heading>
          <View style={styles.card}>
            {isMember ? (
              members.length > 0 ? (
                <>
                  <View style={styles.roster}>
                    {roster.map((m) => (
                      <View key={m.userId} style={styles.rosterItem}>
                        <View style={styles.rosterAvatar}>
                          <Text style={styles.rosterInitial}>{(m.displayName ?? '?').slice(0, 1).toUpperCase()}</Text>
                        </View>
                        <Text style={styles.rosterName} numberOfLines={1}>
                          {m.isMe ? 'You' : m.displayName ?? 'Someone'}
                        </Text>
                      </View>
                    ))}
                  </View>
                  {members.length > roster.length && (
                    <Pressable onPress={() => navigation.navigate('ChatInfo', { id })} accessibilityRole="button">
                      <Text style={styles.link}>+{members.length - roster.length} more · See all in Chat info</Text>
                    </Pressable>
                  )}
                </>
              ) : (
                <Text style={styles.cardSub}>{spark.joinedCount} going. Names show up here as people join.</Text>
              )
            ) : (
              <Text style={styles.cardSub}>{spark.joinedCount} going. Who is going is shown to people who join.</Text>
            )}
            {isHost && (spark.waitlistCount ?? 0) > 0 && (
              <Text style={[styles.cardSub, styles.gap]}>{spark.waitlistCount} on the waitlist</Text>
            )}
            {spark.myStatus === 'waitlisted' && <Text style={[styles.cardMain, styles.gap]}>You are on the waitlist</Text>}
          </View>

          <Heading>Rules</Heading>
          <View style={styles.card}>
            <Rule text={spark.joinMode === 'approval' ? 'The host approves each request' : 'Anyone who fits can join straight away'} />
            <Rule text={spark.audience === 'verified' ? 'Verified members only' : 'Open to anyone'} />
            <Rule text="Only the host can cancel" />
          </View>

          {notice !== '' && (
            <Text style={styles.notice} accessibilityRole="alert">
              {notice}
            </Text>
          )}
          {error !== '' && <Text style={styles.error}>{error}</Text>}

          <View style={styles.safety}>
            <Pressable onPress={report} accessibilityRole="button" hitSlop={8}>
              <Text style={styles.safetyLink}>Report this Spark</Text>
            </Pressable>
            {others && (
              <Pressable onPress={blockHost} accessibilityRole="button" hitSlop={8}>
                <Text style={styles.safetyLink}>Block host</Text>
              </Pressable>
            )}
          </View>
        </View>
      </ScrollView>

      <View style={styles.bar}>
        <View style={styles.barText}>
          <Text style={styles.barSmall}>{closed ? (spark.status === 'cancelled' ? 'Cancelled' : 'Ended') : left === 0 ? 'This Spark is full' : 'Free to join'}</Text>
          <Text style={styles.barMain}>{isHost ? "You're hosting" : isMember ? "You're going" : isWaiting ? 'Request pending' : 'Save your spot'}</Text>
        </View>
        {closed ? (
          <Action label={spark.status === 'cancelled' ? 'Cancelled' : 'Ended'} disabled />
        ) : isHost ? (
          <>
            <Action label="Manage" onPress={() => navigation.navigate('ChatInfo', { id })} />
            <Action label="Open chat" primary onPress={() => navigation.navigate('Chat', { id, title: spark.title })} />
          </>
        ) : isMember ? (
          <>
            <Action label="Leave" danger busy={busy} onPress={leave} />
            <Action label="Open chat" primary onPress={() => navigation.navigate('Chat', { id, title: spark.title })} />
          </>
        ) : isWaiting ? (
          <Action label={spark.myStatus === 'requested' ? 'Requested' : 'Waitlisted'} disabled />
        ) : (
          <Action
            label={left === 0 ? 'Join waitlist' : spark.joinMode === 'approval' ? 'Request' : 'Join'}
            primary
            busy={busy}
            onPress={join}
          />
        )}
      </View>
    </View>
  );
}

function Heading({ children }: { children: string }) {
  return <Text style={styles.heading}>{children}</Text>;
}

function Rule({ text }: { text: string }) {
  return (
    <View style={styles.rule}>
      <Ionicons name="checkmark-circle" size={16} color={colors.primary} />
      <Text style={styles.ruleText}>{text}</Text>
    </View>
  );
}

function Fact({ label, value, sub, accent }: { label: string; value: string; sub?: string; accent?: boolean }) {
  return (
    <View style={styles.fact}>
      <Text style={styles.factLabel}>{label}</Text>
      <Text style={[styles.factValue, accent && styles.factValueAccent]}>{value}</Text>
      {sub ? <Text style={styles.factSub}>{sub}</Text> : null}
    </View>
  );
}

function Action({ label, primary, danger, disabled, busy, onPress }: { label: string; primary?: boolean; danger?: boolean; disabled?: boolean; busy?: boolean; onPress?: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || busy}
      accessibilityRole="button"
      style={({ pressed }) => [styles.action, primary ? styles.actionPrimary : styles.actionQuiet, (disabled || busy) && styles.actionOff, pressed && styles.pressed]}
    >
      <Text style={[styles.actionText, primary && styles.actionTextPrimary, danger && styles.actionDanger]}>{busy ? '…' : label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surface },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl, backgroundColor: colors.bg },
  scroll: { flex: 1, backgroundColor: colors.surface },
  content: { paddingBottom: 130 },

  hero: { height: 260, paddingTop: 56, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  heroDisc: { width: 180, height: 180, borderRadius: 90, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', shadowColor: colors.dark, shadowOpacity: 0.08, shadowRadius: 20, shadowOffset: { width: 0, height: 10 } },
  heroImage: { width: 135, height: 135 },
  circle: { position: 'absolute', top: 58, width: 42, height: 42, borderRadius: 21, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', shadowColor: colors.dark, shadowOpacity: 0.1, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } },
  circleLeft: { position: 'absolute', top: 58, left: space.xl },
  circleRight: { right: space.lg },
  soonPill: { position: 'absolute', left: space.lg, bottom: space.lg, flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: colors.surface, paddingHorizontal: 12, paddingVertical: 7, borderRadius: radius.pill },
  soonDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.primary },
  soonDotMuted: { backgroundColor: colors.faint },
  soonText: { fontSize: 13, fontWeight: '700', color: colors.ink },

  sheet: { marginTop: -28, backgroundColor: colors.surface, borderTopLeftRadius: 32, borderTopRightRadius: 32, paddingHorizontal: space.xl, paddingTop: space.xl, paddingBottom: space.xl, gap: space.md },
  banner: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.primarySoft, borderRadius: radius.lg, padding: space.md },
  bannerText: { flex: 1, gap: 2 },
  bannerTitle: { fontSize: 15, fontWeight: '800', color: colors.ink },
  bannerSub: { fontSize: 12, color: colors.muted },
  bannerBtn: { height: 34, paddingHorizontal: space.lg, borderRadius: radius.pill, backgroundColor: colors.primary, justifyContent: 'center' },
  bannerBtnText: { color: colors.onPrimary, fontWeight: '700', fontSize: 13 },
  kicker: { fontSize: 12, fontWeight: '700', letterSpacing: 0.6, color: colors.primary },
  title: { fontSize: 30, fontWeight: '800', letterSpacing: -0.8, lineHeight: 34, color: colors.ink },
  placeRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  placeText: { fontSize: 15, color: colors.muted },

  facts: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg, borderRadius: radius.lg, paddingVertical: space.md, marginTop: space.sm },
  fact: { flex: 1, alignItems: 'center', gap: 2 },
  factDivider: { width: StyleSheet.hairlineWidth, height: 32, backgroundColor: colors.border },
  factLabel: { fontSize: 12, color: colors.muted, fontWeight: '600' },
  factValue: { fontSize: 16, fontWeight: '800', color: colors.ink },
  factValueAccent: { color: colors.primary },
  factSub: { fontSize: 11, color: colors.faint },

  progressBlock: { gap: space.sm },
  progressTrack: { height: 6, borderRadius: 3, backgroundColor: colors.chip, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: colors.primary, borderRadius: 3 },
  progressText: { fontSize: 13, color: colors.muted, fontWeight: '600' },

  heading: { fontSize: 12, fontWeight: '700', letterSpacing: 0.5, color: colors.muted, textTransform: 'uppercase', marginTop: space.md, marginLeft: 4 },
  card: { backgroundColor: colors.bg, borderRadius: radius.lg, padding: space.lg, gap: 4 },
  cardMain: { fontSize: 15, fontWeight: '700', color: colors.ink, lineHeight: 21 },
  cardSub: { fontSize: 13, color: colors.muted, lineHeight: 18 },
  cardLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 0.5, color: colors.muted, textTransform: 'uppercase' },
  gap: { marginTop: space.sm },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginVertical: space.sm },
  locked: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  noteText: { fontSize: 15, lineHeight: 23, color: colors.inkSoft },

  hostRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  hostAvatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  hostInitial: { color: colors.primary, fontSize: 17, fontWeight: '800' },
  hostText: { flex: 1, gap: 2 },

  roster: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  rosterItem: { width: 56, alignItems: 'center', gap: 4 },
  rosterAvatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  rosterInitial: { color: colors.primary, fontSize: 16, fontWeight: '800' },
  rosterName: { fontSize: 11, color: colors.muted, maxWidth: 56 },
  link: { fontSize: 14, fontWeight: '700', color: colors.primary, marginTop: space.sm },

  rule: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 3 },
  ruleText: { fontSize: 14, color: colors.inkSoft },

  notice: { fontSize: 13, color: colors.primary, marginTop: space.sm },
  error: { fontSize: 13, color: colors.danger },
  safety: { flexDirection: 'row', justifyContent: 'center', gap: space.xl, marginTop: space.lg },
  safetyLink: { fontSize: 13, color: colors.muted, textDecorationLine: 'underline' },

  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: 30, backgroundColor: colors.surface, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  barText: { flex: 1, minWidth: 0 },
  barSmall: { fontSize: 12, color: colors.muted, fontWeight: '600' },
  barMain: { fontSize: 16, fontWeight: '800', color: colors.ink, letterSpacing: -0.2 },
  action: { height: 54, minWidth: 64, paddingHorizontal: 20, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center' },
  actionPrimary: { backgroundColor: colors.primary },
  actionQuiet: { backgroundColor: colors.chip },
  actionOff: { opacity: 0.45 },
  actionText: { fontSize: 16, fontWeight: '700', color: colors.ink },
  actionTextPrimary: { color: colors.onPrimary },
  actionDanger: { color: colors.danger },
  pressed: { transform: [{ scale: 0.98 }] },
});
