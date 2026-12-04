import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View, TextInput } from 'react-native';
import { useFocusEffect, useNavigation, type NavigationProp } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { api, ApiError } from '../api';
import { usePlan } from '../plan';
import { useSession } from '../session';
import { ScreenHeader } from '../components/ScreenHeader';
import { ConfirmSheet } from '../components/ConfirmSheet';
import { Toggle } from '../components/Toggle';
import type { RootStackParamList } from '../navigation';
import { WEB_URL } from '../config';
import { currentPoint } from '../location';
import { colors, radius, setTheme, space, themedStyles } from '../theme';
import { getThemeChoice, saveThemeChoice, THEME_LABEL, type ThemeChoice } from '../appearance';

type Me = {
  isAdmin?: boolean;
  userId: string;
  phone: string | null;
  displayName: string | null;
  bio: string | null;
  avatar: string | null;
  notifyReminders: boolean;
  notifyChat: boolean;
  notifyFollows: boolean;
  freeSlots?: string[];
  interests?: string[];
  prompts?: { key: string; answer: string }[];
};
type Stats = { hosted: number; joined: number; checkedIn: number; upcoming: number; memberSince: string; badges?: { key: string; label: string }[] };
type Insights = { sparks: number; joined: number; checkedIn: number; noShows: number; attendanceRate: number | null; noShowRate: number | null; repeatAttendees: number };
const PROMPT_COUNT = 3;
type Blocked = { userId: string; displayName: string | null };

/** Your profile: photo, name and bio, what you have done on Spark, notification settings, blocked people, feedback and sign out. */
export function ProfileScreen() {
  const nav = useNavigation<NavigationProp<RootStackParamList>>();
  const { signOut } = useSession();
  const [deleteErr, setDeleteErr] = useState('');
  const [themeChoice, setThemeChoice] = useState<ThemeChoice>(getThemeChoice());

  function chooseTheme() {
    const options: ThemeChoice[] = ['system', 'light', 'dark'];
    Alert.alert('Theme', 'Choose how Spark looks.', [
      ...options.map((c) => ({
        text: THEME_LABEL[c],
        onPress: () => {
          setThemeChoice(c);
          setTheme(c);
          void saveThemeChoice(c);
        },
      })),
      { text: 'Cancel', style: 'cancel' as const },
    ]);
  }
  const [me, setMe] = useState<Me | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [blocked, setBlocked] = useState<Blocked[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const planState = usePlan();
  const [insights, setInsights] = useState<Insights | null>(null);
  const isPro = planState.info?.plan === 'pro';
  const [draftName, setDraftName] = useState('');
  const [draftBio, setDraftBio] = useState('');
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [signOutOpen, setSignOutOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [feedbackKind, setFeedbackKind] = useState<'feature' | 'bug'>('feature');
  const [feedbackText, setFeedbackText] = useState('');

  const load = useCallback(async () => {
    try {
      const [m, s, b] = await Promise.all([api<Me>('/me'), api<Stats>('/me/stats'), api<{ blocked: Blocked[] }>('/blocks')]);
      setMe(m);
      setStats(s);
      setBlocked(b.blocked);
      setError('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load your profile');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
      void planState.refresh();
    }, [load]),
  );

  useEffect(() => {
    if (!isPro) return;
    void api<Insights>('/me/insights').then(setInsights).catch(() => setInsights(null));
  }, [isPro]);

  async function startTrial() {
    try {
      await api('/me/plan/trial', { method: 'POST' });
      await planState.refresh();
      Alert.alert('Host Pro is on', 'Your 14-day free trial has started.');
    } catch (e) {
      Alert.alert('Could not start the trial', e instanceof ApiError ? e.message : 'Try again in a moment.');
    }
  }

  // A private calendar link: the phone's calendar app keeps the Sparks you are in up to date.
  async function subscribeCalendar() {
    try {
      const { url } = await api<{ url: string }>('/me/calendar-link', { method: 'POST' });
      await Linking.openURL(url);
    } catch (e) {
      Alert.alert('Could not add the calendar', e instanceof ApiError ? e.message : 'Try again in a moment.');
    }
  }

  // Opens Razorpay's payment page in the browser. Host Pro switches on once the payment is confirmed.
  async function buyPro() {
    try {
      const { payUrl } = await api<{ payUrl: string }>('/me/plan/checkout', { method: 'POST' });
      await Linking.openURL(payUrl);
    } catch (e) {
      Alert.alert('Could not start payment', e instanceof ApiError ? e.message : 'Try again in a moment.');
    }
  }

  /** Saves part of the profile; the server returns the updated values, which we merge in. */
  async function save(patch: Partial<Me> & { avatar?: string | null }) {
    setBusy(true);
    try {
      await api('/me', { method: 'PATCH', body: patch });
      setMe((prev) => (prev ? { ...prev, ...patch } : prev));
    } catch (e) {
      Alert.alert('Could not save', e instanceof ApiError ? e.message : 'Try again in a moment.');
    } finally {
      setBusy(false);
    }
  }

  /** Pick a photo, crop it square, shrink it, and save it as a small JPEG. */
  async function changePhoto() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Photos are off', 'Allow photo access in Settings to choose a profile photo.');
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 });
    if (picked.canceled || !picked.assets[0]) return;
    const small = await ImageManipulator.manipulateAsync(picked.assets[0].uri, [{ resize: { width: 256, height: 256 } }], {
      compress: 0.7,
      format: ImageManipulator.SaveFormat.JPEG,
      base64: true,
    });
    if (!small.base64) return;
    await save({ avatar: `data:image/jpeg;base64,${small.base64}` });
  }

  function photoOptions() {
    const buttons: { text: string; style?: 'cancel' | 'destructive'; onPress?: () => void }[] = [{ text: 'Choose photo', onPress: () => void changePhoto() }];
    if (me?.avatar) buttons.push({ text: 'Remove photo', style: 'destructive', onPress: () => void save({ avatar: null }) });
    buttons.push({ text: 'Cancel', style: 'cancel' });
    Alert.alert('Profile photo', undefined, buttons);
  }

  function openEdit() {
    setDraftName(me?.displayName ?? '');
    setDraftBio(me?.bio ?? '');
    setEditOpen(true);
  }

  async function saveEdit() {
    const name = draftName.trim();
    if (name.length < 1) return;
    await save({ displayName: name, bio: draftBio.trim() });
    setEditOpen(false);
  }

  async function unblock(p: Blocked) {
    try {
      await api(`/blocks/${p.userId}`, { method: 'DELETE' });
      setBlocked((list) => list.filter((x) => x.userId !== p.userId));
    } catch (e) {
      Alert.alert('Could not unblock', e instanceof ApiError ? e.message : 'Try again in a moment.');
    }
  }

  // SOS from the profile: works for the Spark you have joined that is on now. Same window as on the Spark screen.
  async function sendProfileSos() {
    try {
      const mine = await api<Array<{ id: string; title: string; startsAt: string; endsAt: string; myStatus: string }>>('/sparks/mine');
      const now = Date.now();
      const current = mine.find(
        (s) => s.myStatus === 'joined' && now >= new Date(s.startsAt).getTime() - 2 * 3_600_000 && now < new Date(s.endsAt).getTime() + 3_600_000,
      );
      if (!current) {
        Alert.alert('No Spark on right now', 'SOS works at a Spark you have joined, from two hours before it starts until an hour after it ends.');
        return;
      }
      Alert.alert('Send an SOS?', `Your host at ${current.title} is alerted now, with your location if your phone shares it. If someone is in danger, call 112 first.`, [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Send SOS',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              let body: { lat?: number; lng?: number } = {};
              try {
                const { point, denied } = await currentPoint();
                if (!denied) body = { lat: point.lat, lng: point.lng };
              } catch {
                // No fix yet: send without a location.
              }
              try {
                await api(`/sparks/${current.id}/sos`, { method: 'POST', body });
                Alert.alert('SOS sent', 'Your host has been alerted. If you are in danger, call 112 now.', [
                  { text: 'Call 112', onPress: () => void Linking.openURL('tel:112') },
                  { text: 'Close', style: 'cancel' },
                ]);
              } catch (e) {
                Alert.alert('Could not send SOS', e instanceof ApiError ? e.message : 'Try again, or call 112 now.');
              }
            })();
          },
        },
      ]);
    } catch (e) {
      Alert.alert('Could not check your Sparks', e instanceof ApiError ? e.message : 'Try again in a moment.');
    }
  }

  async function sendFeedback() {
    const body = feedbackText.trim();
    if (body.length < 10) return;
    setBusy(true);
    try {
      await api('/feedback', { method: 'POST', body: { kind: feedbackKind, body } });
      setFeedbackText('');
      setFeedbackOpen(false);
      Alert.alert('Thanks', 'We have your feedback.');
    } catch (e) {
      Alert.alert('Could not send', e instanceof ApiError ? e.message : 'Try again in a moment.');
    } finally {
      setBusy(false);
    }
  }

  function confirmSignOut() {
    setSignOutOpen(true);
  }

  if (!me || !stats) {
    return (
      <View style={styles.screen}>
        <ScreenHeader title="Profile" />
        <View style={styles.center}>{error ? <Text style={styles.error}>{error}</Text> : <ActivityIndicator color={colors.primary} />}</View>
      </View>
    );
  }

  const missing = [
    !me.avatar && { key: 'photo', label: 'Add a photo', onPress: photoOptions },
    !me.bio && { key: 'bio', label: 'Write a short bio', onPress: openEdit },
    !me.interests?.length && { key: 'interests', label: 'Pick your interests', onPress: () => nav.navigate('Interests') },
  ].filter((x): x is { key: string; label: string; onPress: () => void } => Boolean(x));

  const initial = (me.displayName ?? '?').slice(0, 1).toUpperCase();
  const masked = me.phone ? `+91 ••••••${me.phone.slice(-4)}` : '';
  const since = new Date(stats.memberSince).toLocaleDateString([], { month: 'short', year: 'numeric' });

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Profile" />
      <ConfirmSheet
        visible={signOutOpen}
        title="Sign out?"
        message="You can sign in again with your phone number."
        confirmLabel="Sign out"
        destructive
        onConfirm={() => {
          setSignOutOpen(false);
          void signOut();
        }}
        onCancel={() => setSignOutOpen(false)}
      />
      <ConfirmSheet
        visible={deleteOpen}
        title="Delete your account?"
        message="Your name, photo, and phone number are removed. Sparks you host are cancelled. This can't be undone."
        confirmLabel={deleting ? 'Deleting…' : 'Delete account'}
        destructive
        onConfirm={async () => {
          setDeleting(true);
          try {
            await api('/me', { method: 'DELETE' });
            setDeleteOpen(false);
            await signOut();
          } catch (e) {
            setDeleteOpen(false);
            setDeleteErr(e instanceof ApiError ? e.message : 'Could not delete your account. Try again.');
          } finally {
            setDeleting(false);
          }
        }}
        onCancel={() => setDeleteOpen(false)}
      />
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <Pressable onPress={photoOptions} accessibilityRole="button" accessibilityLabel="Change profile photo" style={styles.avatarWrap}>
            {me.avatar ? (
              <Image source={{ uri: me.avatar }} style={styles.avatarImg} />
            ) : (
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{initial}</Text>
              </View>
            )}
            <View style={styles.camera}>
              <Text style={styles.cameraText}>Edit</Text>
            </View>
          </Pressable>
          <Text style={styles.name}>{me.displayName ?? 'You'}</Text>
          {me.bio ? <Text style={styles.bio}>{me.bio}</Text> : null}
          <Text style={styles.muted}>
            {masked !== '' ? `${masked} · ` : ''}Member since {since}
          </Text>
          <Pressable onPress={openEdit} accessibilityRole="button" style={styles.editBtn}>
            <Text style={styles.editText}>Edit profile</Text>
          </Pressable>
        </View>

        {missing.length > 0 && (
          <View style={styles.nudge}>
            <View style={styles.nudgeHead}>
              <Text style={styles.nudgeTitle}>{'Finish your profile'}</Text>
              <Text style={styles.nudgeCount}>{3 - missing.length} of 3</Text>
            </View>
            <View style={styles.nudgeBar}>
              <View style={[styles.nudgeFill, { width: `${((3 - missing.length) / 3) * 100}%` }]} />
            </View>
            {missing.map((m) => (
              <Pressable key={m.key} onPress={m.onPress} accessibilityRole="button" style={({ pressed }) => [styles.nudgeRow, pressed && styles.pressed]}>
                <Text style={styles.nudgeRowText}>{m.label}</Text>
                <Text style={styles.nudgeGo}>›</Text>
              </Pressable>
            ))}
          </View>
        )}

        {stats.badges && stats.badges.length > 0 && (
          <View style={styles.badgeRow}>
            {stats.badges.map((b) => (
              <View key={b.key} style={styles.badge}>
                <Text style={styles.badgeText}>{b.label}</Text>
              </View>
            ))}
          </View>
        )}

        <View style={styles.stats}>
          <Stat label="Joined" value={stats.joined} />
          <Stat label="Hosted" value={stats.hosted} />
          <Stat label="Checked in" value={stats.checkedIn} />
          <Stat label="Upcoming" value={stats.upcoming} />
        </View>

        <Pressable onPress={() => nav.navigate('Plans')} accessibilityRole="button" accessibilityLabel="Compare plans" style={styles.plansBanner}>
          <View style={styles.plansBannerText}>
            <Text style={styles.plansBannerTitle}>{isPro ? 'Your plan: Host Pro' : 'Compare plans'}</Text>
            <Text style={styles.plansBannerSub}>See what Free and Host Pro include, and the price</Text>
          </View>
          <Text style={styles.plansBannerGo}>›</Text>
        </Pressable>

        <Section label="Host Pro">
          <View style={styles.proCard}>
            <Text style={styles.proTitle}>{isPro ? 'Host Pro is on' : planState.info?.trialAvailable || planState.info?.paymentsReady ? 'Host Pro' : 'Host Pro · coming soon'}</Text>
            <Text style={styles.proBody}>
              {isPro
                ? `Plan a week ahead, host up to ${planState.limits.capacity} people, run weekly Sparks, and feature one Spark a month.`
                : 'Plan a week ahead, host up to 30 people, run weekly Sparks, and feature one Spark a month.'}
            </Text>
            {!isPro && planState.info?.paymentsReady && (
              <Pressable onPress={() => void buyPro()} accessibilityRole="button" style={styles.proButton}>
                <Text style={styles.proButtonText}>
                  Get Host Pro · ₹{planState.info.priceRupees ?? 299} for {planState.info.periodDays ?? 30} days
                </Text>
              </Pressable>
            )}
            {!isPro && !planState.info?.paymentsReady && planState.info?.trialAvailable && (
              <Pressable onPress={() => void startTrial()} accessibilityRole="button" style={styles.proButton}>
                <Text style={styles.proButtonText}>Start 14-day free trial</Text>
              </Pressable>
            )}
            {isPro && insights && (
              <View style={styles.insights}>
                <Stat label="Attendance" value={insights.attendanceRate === null ? 0 : insights.attendanceRate} />
                <Stat label="No-shows" value={insights.noShowRate === null ? 0 : insights.noShowRate} />
                <Stat label="Repeat" value={insights.repeatAttendees} />
              </View>
            )}
          </View>
        </Section>

        <Section label="Travel mode">
          <Row
            label="Plan a trip"
            value={isPro ? 'Open' : 'Host Pro'}
            onPress={() => (isPro ? nav.navigate('TravelPlan') : Alert.alert('Travel mode is part of Host Pro', 'Plan a trip and look at the Sparks in the city you are going to.'))}
            first
          />
        </Section>

        <Section label="Your Sparks">
          <Row label="Saved Sparks" value="Open" onPress={() => nav.navigate('Saved')} first />
          <Row label="When you're usually free" value={`${me.freeSlots?.length ?? 0} times`} onPress={() => nav.navigate('FreeTime')} />
          <Row label="Calendar subscription" value="Subscribe" onPress={() => void subscribeCalendar()} />
          <Row label="Your chats" value="Open" onPress={() => nav.navigate('Tabs', { screen: 'Chats' } as never)} first />
          <Row label="Sparks you host" value={`${stats.hosted}`} />
        </Section>

        <Section label={'Interests'}>
          <Row
            label={'Interests'}
            value={me.interests?.length ? `${me.interests.length} chosen` : 'Choose'}
            onPress={() => nav.navigate('Interests')}
            first
          />
        </Section>

        <Section label="About you">
          <Row label="Profile prompts" value={`${me.prompts?.length ?? 0} of ${PROMPT_COUNT}`} onPress={() => nav.navigate('EditPrompts')} first />
        </Section>

        <Section label="Spark passport">
          <Row label="Your stamps" value="Open" onPress={() => nav.navigate('Passport')} first />
        </Section>

        <Section label="Appearance">
          <Row label="Theme" value={THEME_LABEL[themeChoice]} onPress={chooseTheme} first />
        </Section>

        <Section label="Notifications">
          <Row label="Choose what reaches your phone" value="Open" onPress={() => nav.navigate('NotificationSettings')} first />
        </Section>

        <Section label="Safety">
          <Row label="SOS at a Spark" value="Send" onPress={() => void sendProfileSos()} first />
          {blocked.length === 0 ? (
            <Row label="Blocked people" value="None" first />
          ) : (
            blocked.map((p, i) => <Row key={p.userId} label={p.displayName ?? 'Someone'} value="Unblock" onPress={() => void unblock(p)} first={i === 0} />)
          )}
        </Section>

        <Section label="Help">
          <Row label="Send feedback" value="Open" onPress={() => setFeedbackOpen(true)} first />
          <Row label="Terms of use" value="Open" onPress={() => void Linking.openURL(`${WEB_URL}/terms`)} />
          <Row label="Privacy policy" value="Open" onPress={() => void Linking.openURL(`${WEB_URL}/privacy`)} />
        </Section>

        {me.isAdmin && (
          <Pressable onPress={() => nav.navigate('AdminReports')} accessibilityRole="button" style={({ pressed }) => [styles.signOut, pressed && styles.pressed]}>
            <Text style={styles.adminText}>Reports (admin)</Text>
          </Pressable>
        )}
        {me.isAdmin && (
          <Pressable onPress={() => nav.navigate('AdminCrashes')} accessibilityRole="button" style={({ pressed }) => [styles.signOut, pressed && styles.pressed]}>
            <Text style={styles.adminText}>Crash reports (admin)</Text>
          </Pressable>
        )}
        <Pressable onPress={confirmSignOut} accessibilityRole="button" style={({ pressed }) => [styles.signOut, pressed && styles.pressed]}>
          <Text style={styles.signOutText}>Sign out</Text>
        </Pressable>
        <Pressable onPress={() => setDeleteOpen(true)} accessibilityRole="button" style={({ pressed }) => [styles.deleteBtn, pressed && styles.pressed]}>
          <Text style={styles.deleteText}>Delete account</Text>
        </Pressable>
        {deleteErr !== '' && <Text style={styles.error}>{deleteErr}</Text>}
        <Text style={styles.footnote}>Spark · {busy ? 'Saving…' : 'All changes saved'}</Text>
      </ScrollView>

      <Modal visible={editOpen} transparent animationType="slide" onRequestClose={() => setEditOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setEditOpen(false)} accessibilityLabel="Close" />
        <View style={styles.sheet}>
          <View style={styles.grabber} />
          <View style={styles.sheetHead}>
            <Pressable onPress={() => setEditOpen(false)} accessibilityRole="button" style={styles.cancelBtn}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
            <Text style={styles.sheetTitle}>Edit profile</Text>
            <Pressable onPress={() => void saveEdit()} disabled={busy || draftName.trim().length < 1} accessibilityRole="button" style={[styles.saveBtn, (busy || draftName.trim().length < 1) && styles.ctaOff]}>
              <Text style={styles.saveText}>Save</Text>
            </Pressable>
          </View>
          <Text style={styles.fieldLabel}>Name</Text>
          <TextInput value={draftName} onChangeText={setDraftName} maxLength={40} placeholder="Your name" placeholderTextColor={colors.faint} style={styles.field} accessibilityLabel="Name" />
          <Text style={styles.fieldLabel}>Bio</Text>
          <TextInput value={draftBio} onChangeText={setDraftBio} maxLength={160} multiline placeholder="A line about you" placeholderTextColor={colors.faint} style={[styles.field, styles.fieldMulti]} accessibilityLabel="Bio" />
          <Text style={styles.hint}>{draftBio.length}/160</Text>
        </View>
      </Modal>

      <Modal visible={feedbackOpen} transparent animationType="slide" onRequestClose={() => setFeedbackOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setFeedbackOpen(false)} accessibilityLabel="Close" />
        <View style={styles.sheet}>
          <View style={styles.grabber} />
          <View style={styles.sheetHead}>
            <Pressable onPress={() => setFeedbackOpen(false)} accessibilityRole="button" style={styles.cancelBtn}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
            <Text style={styles.sheetTitle}>Feedback</Text>
            <Pressable onPress={() => void sendFeedback()} disabled={busy || feedbackText.trim().length < 10} accessibilityRole="button" style={[styles.saveBtn, (busy || feedbackText.trim().length < 10) && styles.ctaOff]}>
              <Text style={styles.saveText}>Send</Text>
            </Pressable>
          </View>
          <View style={styles.segment}>
            {(['feature', 'bug'] as const).map((k) => (
              <Pressable key={k} onPress={() => setFeedbackKind(k)} accessibilityRole="button" accessibilityState={{ selected: k === feedbackKind }} style={[styles.seg, k === feedbackKind && styles.segOn]}>
                <Text style={[styles.segText, k === feedbackKind && styles.segTextOn]}>{k === 'feature' ? 'Feature idea' : 'Report a bug'}</Text>
              </Pressable>
            ))}
          </View>
          <TextInput value={feedbackText} onChangeText={setFeedbackText} maxLength={2000} multiline placeholder="Tell us what you think (at least 10 characters)" placeholderTextColor={colors.faint} style={[styles.field, styles.fieldMulti]} accessibilityLabel="Feedback" />
        </View>
      </Modal>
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

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionLabel}>{label}</Text>
      <View style={styles.card}>{children}</View>
    </View>
  );
}

function Row({ label, value, onPress, first }: { label: string; value: string; onPress?: () => void; first?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined} style={[styles.row, !first && styles.divider]}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </Pressable>
  );
}

function ToggleRow({ label, value, onChange, first }: { label: string; value: boolean; onChange: (v: boolean) => void; first?: boolean }) {
  return (
    <View style={[styles.row, !first && styles.divider]}>
      <Text style={[styles.rowLabel, styles.rowLabelWide]}>{label}</Text>
      <Toggle value={value} onChange={onChange} label={label} />
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  plansBanner: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.primary, borderRadius: radius.lg, padding: space.lg, marginBottom: space.md },
  plansBannerText: { flex: 1, gap: 2 },
  plansBannerTitle: { fontSize: 17, fontWeight: '800', color: colors.onPrimary },
  plansBannerSub: { fontSize: 13, color: colors.onPrimary, opacity: 0.85 },
  plansBannerGo: { fontSize: 28, fontWeight: '700', color: colors.onPrimary },
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  body: { paddingHorizontal: space.xl, paddingBottom: 60, gap: space.lg },
  hero: { alignItems: 'center', gap: space.xs, paddingTop: space.md },
  avatarWrap: { width: 96, height: 96 },
  avatar: { width: 96, height: 96, borderRadius: 48, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  avatarImg: { width: 96, height: 96, borderRadius: 48, backgroundColor: colors.chip },
  avatarText: { color: colors.onPrimary, fontSize: 38, fontWeight: '800' },
  camera: { position: 'absolute', right: -4, bottom: -2, backgroundColor: colors.surface, borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 4, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  cameraText: { fontSize: 12, fontWeight: '700', color: colors.ink },
  name: { fontSize: 22, fontWeight: '800', color: colors.ink, letterSpacing: -0.4, marginTop: space.sm },
  bio: { fontSize: 14, color: colors.inkSoft, textAlign: 'center' },
  muted: { fontSize: 13, color: colors.muted },
  editBtn: { marginTop: space.sm, height: 36, paddingHorizontal: space.xl, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, justifyContent: 'center' },
  editText: { fontSize: 14, fontWeight: '700', color: colors.ink },
  stats: { flexDirection: 'row', backgroundColor: colors.surface, borderRadius: radius.lg, paddingVertical: space.lg },
  stat: { flex: 1, alignItems: 'center', gap: 2 },
  statValue: { fontSize: 20, fontWeight: '800', color: colors.primary },
  statLabel: { fontSize: 12, fontWeight: '600', color: colors.muted },
  section: { gap: space.xs },
  sectionLabel: { fontSize: 12, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5, marginLeft: 4 },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, paddingHorizontal: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md, minHeight: 52, paddingVertical: 12 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  rowLabel: { fontSize: 15, color: colors.ink },
  rowLabelWide: { flex: 1 },
  rowValue: { fontSize: 15, color: colors.muted, fontWeight: '600' },
  signOut: { height: 52, borderRadius: radius.lg, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  adminText: { color: colors.primary, fontSize: 16, fontWeight: '700' },
  deleteBtn: { height: 48, alignItems: 'center', justifyContent: 'center' },
  deleteText: { color: colors.danger, fontSize: 14, fontWeight: '600' },
  signOutText: { color: colors.danger, fontSize: 16, fontWeight: '700' },
  footnote: { fontSize: 12, color: colors.muted, textAlign: 'center' },
  error: { color: colors.danger, fontSize: 14 },
  pressed: { transform: [{ scale: 0.98 }] },
  backdrop: { flex: 1, backgroundColor: 'rgba(14,23,20,0.35)' },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: space.xl, paddingTop: space.sm, paddingBottom: 40, gap: space.md },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.chip },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sheetTitle: { fontSize: 17, fontWeight: '800', color: colors.ink },
  cancelBtn: { height: 36, paddingHorizontal: space.lg, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, justifyContent: 'center' },
  cancelText: { fontSize: 14, fontWeight: '600', color: colors.inkSoft },
  saveBtn: { height: 36, paddingHorizontal: space.xl, borderRadius: radius.pill, backgroundColor: colors.primary, justifyContent: 'center' },
  saveText: { fontSize: 14, fontWeight: '700', color: colors.onPrimary },
  ctaOff: { opacity: 0.4 },
  fieldLabel: { fontSize: 12, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.4 },
  field: { fontSize: 16, color: colors.ink, backgroundColor: colors.bg, borderRadius: radius.md, paddingHorizontal: space.lg, paddingVertical: 12 },
  fieldMulti: { minHeight: 96, textAlignVertical: 'top' },
  hint: { fontSize: 12, color: colors.muted, textAlign: 'right' },
  segment: { flexDirection: 'row', backgroundColor: colors.chip, borderRadius: radius.md, padding: 4, gap: 4 },
  seg: { flex: 1, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: colors.surface },
  segText: { fontSize: 14, fontWeight: '600', color: colors.muted },
  segTextOn: { color: colors.ink },
  nudge: { backgroundColor: colors.surface, borderRadius: 22, padding: space.lg, gap: space.sm },
  nudgeHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  nudgeTitle: { fontSize: 16, fontWeight: '800', color: colors.ink },
  nudgeCount: { fontSize: 13, fontWeight: '700', color: colors.primary },
  nudgeBar: { height: 6, borderRadius: 3, backgroundColor: colors.chip, overflow: 'hidden' },
  nudgeFill: { height: 6, borderRadius: 3, backgroundColor: colors.primary },
  nudgeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  nudgeRowText: { fontSize: 15, fontWeight: '600', color: colors.ink },
  nudgeGo: { fontSize: 20, color: colors.primary, fontWeight: '700' },
  viewPick: { backgroundColor: colors.surface, borderRadius: 22, padding: space.lg, gap: space.sm },
  viewHint: { fontSize: 14, color: colors.muted },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, justifyContent: 'center' },
  badge: { backgroundColor: colors.primarySoft, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 5 },
  badgeText: { color: colors.primary, fontSize: 12, fontWeight: '700' },
  proCard: { backgroundColor: colors.surface, borderRadius: 22, padding: space.lg, gap: space.sm },
  proTitle: { fontSize: 17, fontWeight: '800', color: colors.ink },
  proBody: { fontSize: 14, color: colors.muted, lineHeight: 20 },
  proButton: { height: 46, borderRadius: radius.lg, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginTop: space.xs },
  proButtonText: { color: colors.onPrimary, fontSize: 15, fontWeight: '700' },
  insights: { flexDirection: 'row', gap: space.sm, marginTop: space.sm },
}));
