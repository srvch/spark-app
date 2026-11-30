import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, Modal, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { addToCalendar, openDirections } from '../calendar';
import { api, ApiError } from '../api';
import { usePlan } from '../plan';
import { CATEGORY_LABEL, type Category } from '../config';
import { CATEGORY_IMAGE } from '../categoryImages';
import type { RootProps } from '../navigation';
import { colors, radius, space } from '../theme';
import type { ChatMember, SparkDetail } from '../types';
import { formatWhen } from '../components/SparkCard';
import { Celebration } from '../components/Celebration';
import { ReviewSheet } from '../components/ReviewSheet';
import { API_URL } from '../config';
import { ConfirmSheet } from '../components/ConfirmSheet';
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
/** The reviews for a Spark. `feedback` holds the private issue counts, and is null unless you are the host or an admin. */
type ReviewsData = {
  average: number | null;
  count: number;
  reviews: { rating: number; comment: string; displayName: string | null; mine: boolean }[];
  feedback: { total: number; tags: Record<string, number> } | null;
};

export function SparkScreen({ route, navigation }: RootProps<'Spark'>) {
  const { id, justCreated } = route.params;
  const [spark, setSpark] = useState<SparkDetail | null>(null);
  const [members, setMembers] = useState<ChatMember[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [showBanner, setShowBanner] = useState(Boolean(justCreated));
  const [celebrate, setCelebrate] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [reviews, setReviews] = useState<ReviewsData | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const insets = useSafeAreaInsets();
  const [interested, setInterested] = useState(false);
  // The share sheet: the Spark's link and its QR code, made by the server when you share.
  const [shareQr, setShareQr] = useState<{ link: string; qr: string } | null>(null);
  const planState = usePlan();

  const load = useCallback(async () => {
    try {
      const d = await api<SparkDetail>(`/sparks/${id}`);
      setSpark(d);
      setInterested(d.myInterested === true);
      setError('');
      if ((d.myStatus === 'host' || d.myStatus === 'joined') && new Date(d.endsAt).getTime() <= Date.now()) {
        api<ReviewsData>(`/sparks/${id}/reviews`)
          .then(setReviews)
          .catch(() => setReviews(null));
      }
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
      if (res?.status === 'joined') setCelebrate(true);
      else if (res?.status === 'waitlisted') setNotice("This Spark is full. You're on the waitlist.");
      else if (res?.status === 'requested') setNotice('Request sent. The host will reply.');
      await load();
    } catch (e) {
      setNotice(e instanceof ApiError ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  function leave() {
    setConfirmLeave(true);
  }

  // The host cancels the Spark; the server tells everyone who joined, asked to join, or is waitlisted.
  function doCancel() {
    setConfirmCancel(false);
    setBusy(true);
    api(`/sparks/${id}/cancel`, { method: 'POST' })
      .then(() => load())
      .catch((e) => setNotice(e instanceof ApiError ? e.message : 'Could not cancel this Spark'))
      .finally(() => setBusy(false));
  }

  function doLeave() {
    setConfirmLeave(false);
    setBusy(true);
    api(`/sparks/${id}/leave`, { method: 'POST' })
      .then(() => load())
      .catch((e) => setNotice(e instanceof ApiError ? e.message : 'Could not leave'))
      .finally(() => setBusy(false));
  }

  const checkInOpen = !!spark && Date.now() >= new Date(spark.startsAt).getTime() - 30 * 60_000 && Date.now() <= new Date(spark.endsAt).getTime();

  async function checkIn() {
    setChecking(true);
    try {
      await api(`/sparks/${id}/checkin`, { method: 'POST' });
      await load();
    } catch (e) {
      setNotice(e instanceof ApiError ? e.message : 'Could not check in');
    } finally {
      setChecking(false);
    }
  }

  // The host marks who came, or who did not, while or after the Spark.
  async function markPresence(userId: string, action: 'came' | 'no-show') {
    try {
      await api(`/sparks/${id}/members/${userId}/${action}`, { method: 'POST' });
      await load();
    } catch (e) {
      setNotice(e instanceof ApiError ? e.message : 'Could not update');
    }
  }

  async function submitReview(rating: number, comment: string, issues: string[]) {
    setReviewBusy(true);
    try {
      await api(`/sparks/${id}/review`, { method: 'POST', body: { rating, comment, issues } });
      setReviewOpen(false);
      setNotice('Thanks for your review');
      await load();
    } catch (e) {
      setNotice(e instanceof ApiError ? e.message : 'Could not send your review');
    } finally {
      setReviewBusy(false);
    }
  }

  async function toggleInterest() {
    try {
      if (interested) await api(`/sparks/${id}/interest`, { method: 'DELETE' });
      else await api(`/sparks/${id}/interest`, { method: 'POST' });
      setInterested(!interested);
    } catch (e) {
      Alert.alert('Could not update', e instanceof ApiError ? e.message : 'Try again in a moment.');
    }
  }

  async function featureSpark() {
    try {
      await api(`/sparks/${id}/feature`, { method: 'POST' });
      Alert.alert('Featured', 'Your Spark is featured for the next 24 hours.');
    } catch (e) {
      Alert.alert('Could not feature this Spark', e instanceof ApiError ? e.message : 'Try again in a moment.');
    }
  }

  async function share() {
    if (!spark) return;
    try {
      setShareQr(await api<{ link: string; qr: string }>(`/sparks/${id}/share-qr`));
    } catch (e) {
      Alert.alert('Could not share', e instanceof ApiError ? e.message : 'Try again in a moment.');
    }
  }

  function sendLink() {
    if (!spark || !shareQr) return;
    void Share.share({ message: `${spark.title} · ${fullWhen(spark.startsAt, spark.endsAt)} · ${spark.areaLabel}\n${shareQr.link}` }).catch(() => undefined);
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
      <ConfirmSheet
        visible={confirmCancel}
        title="Cancel this Spark?"
        message="Everyone who joined, asked to join, or is on the waitlist will be told. This can't be undone."
        confirmLabel="Cancel Spark"
        destructive
        onConfirm={doCancel}
        onCancel={() => setConfirmCancel(false)}
      />
      <ConfirmSheet
        visible={confirmLeave}
        title="Leave this Spark?"
        message="You can join again later if there is a spot."
        confirmLabel="Leave"
        destructive
        onConfirm={doLeave}
        onCancel={() => setConfirmLeave(false)}
      />
      <ReviewSheet visible={reviewOpen} busy={reviewBusy} onSubmit={submitReview} onClose={() => setReviewOpen(false)} />
      <Celebration
        visible={celebrate}
        title="You're in!"
        subtitle={`See you at ${clock(spark.startsAt)}. Say hi in the chat.`}
        onChat={() => {
          setCelebrate(false);
          navigation.navigate('Chat', { id, title: spark.title });
        }}
        onDone={() => setCelebrate(false)}
      />
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.topBar}>
          <Pressable onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="Back" style={styles.topCircle}>
            <Ionicons name="chevron-back" size={20} color={colors.ink} />
          </Pressable>
          <Text style={styles.topTitle}>Spark</Text>
          <Pressable onPress={share} accessibilityRole="button" accessibilityLabel="Share" style={styles.topCircle}>
            <Ionicons name="share-outline" size={19} color={colors.ink} />
          </Pressable>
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

          <View style={styles.ticket}>
            <View style={styles.ticketHead}>
              <View style={styles.kickerRow}>
                <Text style={styles.ticketKicker}>{(CATEGORY_LABEL[category] ?? spark.category).toUpperCase()} · {formatWhen(spark.startsAt).toUpperCase()}</Text>
                {pill && (
                  <View style={styles.ticketPill}>
                    <Text style={styles.ticketPillText}>{pill}</Text>
                  </View>
                )}
              </View>
              <Text style={styles.ticketTitle}>{spark.title}</Text>
              <Text style={styles.ticketPlace}>{spark.areaLabel} · {Math.round((new Date(spark.endsAt).getTime() - new Date(spark.startsAt).getTime()) / 60_000)} min</Text>
            </View>

            <View style={styles.ticketFacts}>
              <View style={styles.ticketFact}>
                <Text style={styles.ticketLabel}>STARTS</Text>
                <Text style={styles.ticketValue}>{clock(spark.startsAt)}</Text>
              </View>
              <View style={[styles.ticketFact, styles.ticketFactRight]}>
                <Text style={styles.ticketLabel}>SPOTS</Text>
                <Text style={[styles.ticketValue, styles.ticketValueAccent]}>{left === 0 ? 'Full' : `${left} left`}</Text>
              </View>
            </View>

            <View style={styles.tear}>
              {Array.from({ length: 36 }).map((_, i) => (
                <View key={i} style={styles.tearDot} />
              ))}
              <View style={[styles.notch, styles.notchLeft]} />
              <View style={[styles.notch, styles.notchRight]} />
            </View>

            <View style={styles.ticketBody}>
              <View style={styles.ticketRow}>
                <Text style={styles.ticketRowLabel}>Venue</Text>
                <Text style={styles.ticketRowValue}>{isMember && spark.venueText ? spark.venueText : 'Shared after you join'}</Text>
              </View>
              <View style={styles.ticketRow}>
                <Text style={styles.ticketRowLabel}>Host</Text>
                {isHost ? (
                  <Text style={styles.ticketRowValue}>You</Text>
                ) : (
                  <Pressable onPress={() => navigation.navigate('HostProfile', { id: spark.hostId, name: spark.hostName ?? undefined })} accessibilityRole="button" accessibilityLabel={`View ${spark.hostName ?? 'host'}'s profile`}>
                    <Text style={[styles.ticketRowValue, styles.hostLink]}>{spark.hostName ?? 'A neighbour'} ›</Text>
                  </Pressable>
                )}
              </View>
              <View style={styles.ticketRow}>
                <Text style={styles.ticketRowLabel}>Going</Text>
                <Text style={styles.ticketRowValue}>{spark.joinedCount} of {spark.capacity}</Text>
              </View>
              <View style={styles.ticketRow}>
                <Text style={styles.ticketRowLabel}>Who can join</Text>
                <Text style={styles.ticketRowValue}>{spark.audience === 'verified' ? 'Verified only' : 'Anyone'}</Text>
              </View>
              {isHost && spark.status === 'active' && !closed && (
                <View style={styles.ticketActions}>
                  <Pressable onPress={() => setConfirmCancel(true)} accessibilityRole="button" style={({ pressed }) => [styles.ticketAction, styles.ticketActionDanger, pressed && styles.pressedSoft]}>
                    <Ionicons name="close-circle-outline" size={16} color={colors.danger} />
                    <Text style={[styles.ticketActionText, styles.ticketActionTextDanger]}>Cancel Spark</Text>
                  </Pressable>
                </View>
              )}
              {isHost && (
                <View style={styles.ticketActions}>
                  <Pressable onPress={() => navigation.navigate('Interested', { id })} accessibilityRole="button" style={({ pressed }) => [styles.ticketAction, pressed && styles.pressedSoft]}>
                    <Ionicons name="people-outline" size={16} color={colors.primary} />
                    <Text style={styles.ticketActionText}>Who is interested</Text>
                  </Pressable>
                  {planState.limits.featuredPerMonth > 0 && (
                    <Pressable onPress={() => void featureSpark()} accessibilityRole="button" style={({ pressed }) => [styles.ticketAction, pressed && styles.pressedSoft]}>
                      <Ionicons name="flash-outline" size={16} color={colors.primary} />
                      <Text style={styles.ticketActionText}>Feature this Spark</Text>
                    </Pressable>
                  )}
                </View>
              )}
              {!isMember && !closed && (
                <View style={styles.ticketActions}>
                  <Pressable
                    onPress={() => void toggleInterest()}
                    accessibilityRole="button"
                    accessibilityState={{ selected: interested }}
                    style={({ pressed }) => [styles.ticketAction, interested && styles.ticketActionOn, pressed && styles.pressedSoft]}
                  >
                    <Ionicons name={interested ? 'heart' : 'heart-outline'} size={16} color={interested ? colors.onPrimary : colors.primary} />
                    <Text style={[styles.ticketActionText, interested && styles.ticketActionTextOn]}>{interested ? "You're interested" : "I'm interested"}</Text>
                  </Pressable>
                </View>
              )}
              {isMember && (
                <View style={styles.ticketActions}>
                  <Pressable
                    onPress={() => void addToCalendar({ id, title: spark.title, startsAt: spark.startsAt, endsAt: spark.endsAt, location: spark.venueText ?? spark.areaLabel, description: spark.description }).catch(() => Alert.alert('Could not add', 'Try again in a moment.'))}
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.ticketAction, pressed && styles.pressedSoft]}
                  >
                    <Ionicons name="calendar-outline" size={16} color={colors.primary} />
                    <Text style={styles.ticketActionText}>Add to calendar</Text>
                  </Pressable>
                  {spark.venueText ? (
                    <Pressable
                      onPress={() => void openDirections(`${spark.venueText}, ${spark.areaLabel}`).catch(() => Alert.alert('Could not open maps', 'Try again in a moment.'))}
                      accessibilityRole="button"
                      style={({ pressed }) => [styles.ticketAction, pressed && styles.pressedSoft]}
                    >
                      <Ionicons name="navigate-outline" size={16} color={colors.primary} />
                      <Text style={styles.ticketActionText}>Directions</Text>
                    </Pressable>
                  ) : null}
                </View>
              )}
            </View>
          </View>

        </View>
        {isHost && spark.members && spark.members.some((m) => m.status === 'joined') && Date.now() >= new Date(spark.startsAt).getTime() - 30 * 60_000 && (
          <View style={styles.reviewsWrap}>
            <Text style={styles.heading}>Who came</Text>
            <View style={styles.reviewCard}>
              {spark.members
                .filter((m) => m.status === 'joined')
                .map((m, i) => (
                  <View key={m.userId} style={[styles.presenceRow, i > 0 && styles.reviewDivider]}>
                    <Text style={styles.reviewText} numberOfLines={1}>{m.displayName ?? 'Someone'}</Text>
                    <View style={styles.presenceBtns}>
                      <Pressable onPress={() => void markPresence(m.userId, 'came')} accessibilityRole="button" accessibilityLabel={`Mark ${m.displayName ?? 'this person'} as here`} style={[styles.presenceBtn, m.checkedIn && styles.presenceBtnOn]}>
                        <Text style={[styles.presenceText, m.checkedIn && styles.presenceTextOn]}>Here</Text>
                      </Pressable>
                      {new Date(spark.endsAt).getTime() <= Date.now() && !m.checkedIn && (
                        <Pressable onPress={() => void markPresence(m.userId, 'no-show')} accessibilityRole="button" accessibilityLabel={`Mark ${m.displayName ?? 'this person'} as a no-show`} style={[styles.presenceBtn, m.noShow && styles.presenceBtnWarn]}>
                          <Text style={[styles.presenceText, m.noShow && styles.presenceTextOn]}>No-show</Text>
                        </Pressable>
                      )}
                    </View>
                  </View>
                ))}
            </View>
          </View>
        )}
        {reviews !== null && (
          <View style={styles.reviewsWrap}>
            <Text style={styles.heading}>Reviews{reviews.average !== null ? ` · ${reviews.average.toFixed(1)} ★ (${reviews.count})` : ''}</Text>
            <View style={styles.reviewCard}>
              {reviews.reviews.length === 0 ? (
                <Text style={styles.reviewEmpty}>No reviews yet.</Text>
              ) : (
                reviews.reviews.map((r, i) => (
                  <View key={i} style={[styles.reviewRow, i > 0 && styles.reviewDivider]}>
                    <Text style={styles.reviewStars}>{'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)}</Text>
                    {r.comment ? <Text style={styles.reviewText}>{r.comment}</Text> : null}
                    <Text style={styles.reviewBy}>{r.mine ? 'You' : r.displayName ?? 'Someone'}</Text>
                  </View>
                ))
              )}
            </View>
            {reviews.feedback !== null && reviews.feedback.total > 0 && (
              <View style={styles.feedbackBox}>
                <Text style={styles.feedbackTitle}>Private feedback for you · {reviews.feedback.total}</Text>
                {Object.entries(reviews.feedback.tags)
                  .filter(([, n]) => n > 0)
                  .map(([tag, n]) => (
                    <View key={tag} style={styles.feedbackRow}>
                      <Text style={styles.feedbackLabel}>{tag.charAt(0).toUpperCase() + tag.slice(1)}</Text>
                      <Text style={styles.feedbackCount}>{n}</Text>
                    </View>
                  ))}
              </View>
            )}
            {!reviews.reviews.some((r) => r.mine) && (
              <Pressable onPress={() => setReviewOpen(true)} accessibilityRole="button" style={styles.rateBtn}>
                <Text style={styles.rateText}>Rate this Spark</Text>
              </Pressable>
            )}
          </View>
        )}
      </ScrollView>

      <View style={[styles.bar, { paddingBottom: insets.bottom + space.md }]}>
        <View style={styles.barText}>
          <Text style={styles.barSmall}>
            {closed
              ? spark.status === 'cancelled' ? 'Cancelled' : 'Ended'
              : isMember || isWaiting
                ? spark.joinMode === 'approval' ? 'Host approves' : 'Joins instantly'
                : left === 0
                  ? 'Full · waitlist'
                  : spark.joinMode === 'approval' ? 'Host approves' : 'Joins instantly'}
          </Text>
          <Text style={styles.barMain}>{isHost ? "You're hosting" : isMember ? "You're going" : isWaiting ? 'Request pending' : 'Save your spot'}</Text>
        </View>
        {closed ? (
          <Action label={spark.status === 'cancelled' ? 'Cancelled' : 'Ended'} disabled />
        ) : isHost ? (
          <>
            <Action label="Edit" white onPress={() => navigation.navigate('EditSpark', { id })} />
            <Action label="Open chat" primary onPress={() => navigation.navigate('Chat', { id, title: spark.title })} />
          </>
        ) : isMember ? (
          <>
            <Action label="Leave" danger busy={busy} onPress={leave} />
            {checkInOpen && !spark.myCheckedIn ? (
              <Action label={checking ? '…' : 'Check in'} primary busy={checking} onPress={checkIn} />
            ) : (
              <Action label="Open chat" primary onPress={() => navigation.navigate('Chat', { id, title: spark.title })} />
            )}
          </>
        ) : isWaiting ? (
          <Action label={spark.myStatus === 'requested' ? 'Requested' : spark.myWaitPosition ? `Waitlist #${spark.myWaitPosition}` : 'Waitlisted'} disabled />
        ) : (
          <Action
            label={left === 0 ? 'Join waitlist' : spark.joinMode === 'approval' ? 'Request' : 'Join'}
            primary
            busy={busy}
            onPress={join}
          />
        )}
      </View>

      <Modal visible={shareQr !== null} transparent animationType="fade" onRequestClose={() => setShareQr(null)}>
        <Pressable style={styles.qrBackdrop} onPress={() => setShareQr(null)}>
          <Pressable style={styles.qrSheet} onPress={() => undefined}>
            <Text style={styles.qrTitle}>Share this Spark</Text>
            {shareQr && <Image source={{ uri: shareQr.qr }} style={styles.qrImage} accessibilityLabel="QR code for this Spark" />}
            <Text style={styles.qrHint}>Someone can scan this, or you can send the link.</Text>
            <Pressable onPress={sendLink} accessibilityRole="button" style={styles.qrPrimary}>
              <Text style={styles.qrPrimaryText}>Send link</Text>
            </Pressable>
            <Pressable onPress={() => setShareQr(null)} accessibilityRole="button" style={styles.qrClose}>
              <Text style={styles.qrCloseText}>Close</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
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

function Action({ label, primary, white, danger, disabled, busy, onPress }: { label: string; primary?: boolean; white?: boolean; danger?: boolean; disabled?: boolean; busy?: boolean; onPress?: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || busy}
      accessibilityRole="button"
      style={({ pressed }) => [styles.action, primary ? styles.actionPrimary : white ? styles.actionWhite : styles.actionQuiet, (disabled || busy) && styles.actionOff, pressed && styles.pressed]}
    >
      <Text style={[styles.actionText, primary && styles.actionTextPrimary, danger && styles.actionDanger]}>{busy ? '…' : label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surface },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl, backgroundColor: colors.bg },
  scroll: { flex: 1, backgroundColor: colors.surface },
  content: { paddingBottom: 130, flexGrow: 1 },

  hero: { height: 250, paddingTop: 52, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  heroDisc: { width: 150, height: 150, borderRadius: 75, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', shadowColor: colors.dark, shadowOpacity: 0.08, shadowRadius: 20, shadowOffset: { width: 0, height: 10 } },
  heroImage: { width: 108, height: 108 },
  circle: { position: 'absolute', top: 58, width: 42, height: 42, borderRadius: 21, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', shadowColor: colors.dark, shadowOpacity: 0.1, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } },
  circleLeft: { position: 'absolute', top: 58, left: space.xl },
  circleRight: { right: space.lg },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.lg, paddingTop: 52, paddingBottom: space.sm, backgroundColor: colors.bg },
  topCircle: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  topTitle: { fontSize: 16, fontWeight: '700', color: colors.ink },
  ticket: { backgroundColor: colors.surface, borderRadius: 28, overflow: 'hidden', minHeight: 440, justifyContent: 'space-between' },
  ticketHead: { backgroundColor: colors.primary, padding: space.xl + 4, gap: 10 },
  ticketKicker: { flex: 1, fontSize: 12, fontWeight: '700', letterSpacing: 0.6, color: colors.onPrimary, opacity: 0.9 },
  ticketPill: { backgroundColor: colors.surface, borderRadius: radius.pill, paddingHorizontal: 10, height: 24, justifyContent: 'center' },
  ticketPillText: { fontSize: 12, fontWeight: '700', color: colors.primary },
  ticketTitle: { fontSize: 28, fontWeight: '800', letterSpacing: -0.6, lineHeight: 32, color: colors.onPrimary },
  ticketPlace: { fontSize: 15, color: colors.onPrimary, opacity: 0.9 },
  ticketFacts: { flexDirection: 'row', paddingHorizontal: space.xl + 4, paddingVertical: space.xl },
  ticketFact: { flex: 1, gap: 2 },
  ticketFactRight: { alignItems: 'flex-end' },
  ticketLabel: { fontSize: 12, fontWeight: '700', letterSpacing: 0.5, color: colors.muted },
  ticketValue: { fontSize: 30, fontWeight: '800', color: colors.ink, letterSpacing: -0.5 },
  ticketValueAccent: { color: colors.primary },
  tear: { height: 2, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginHorizontal: 18 },
  tearDot: { width: 5, height: 2, borderRadius: 1, backgroundColor: colors.border },
  notch: { position: 'absolute', top: -12, width: 24, height: 24, borderRadius: 12, backgroundColor: colors.bg },
  notchLeft: { left: -28 },
  notchRight: { right: -28 },
  ticketBody: { paddingHorizontal: space.xl + 4, paddingVertical: space.xl, gap: space.lg },
  ticketRow: { flexDirection: 'row', justifyContent: 'space-between', gap: space.md },
  ticketRowLabel: { fontSize: 15, color: colors.muted },
  ticketRowValue: { fontSize: 16, fontWeight: '700', color: colors.ink, flexShrink: 1, textAlign: 'right' },
  hostLink: { color: colors.primary },
  reviewsWrap: { paddingHorizontal: space.lg, gap: space.sm },
  reviewCard: { backgroundColor: colors.surface, borderRadius: 22, paddingHorizontal: space.lg },
  reviewRow: { paddingVertical: 14, gap: 4 },
  reviewDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  reviewStars: { fontSize: 15, color: colors.primary, letterSpacing: 2 },
  reviewText: { fontSize: 15, color: colors.ink, lineHeight: 21 },
  reviewBy: { fontSize: 13, color: colors.muted },
  reviewEmpty: { fontSize: 14, color: colors.muted, paddingVertical: 16 },
  rateBtn: { height: 50, borderRadius: 18, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginTop: space.sm },
  rateText: { color: colors.onPrimary, fontSize: 16, fontWeight: '700' },
  kickerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.primarySoft, paddingHorizontal: 10, height: 26, borderRadius: radius.pill },
  statusText: { fontSize: 12, fontWeight: '700', color: colors.primary },
  soonDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.primary },
  soonDotMuted: { backgroundColor: colors.faint },

  sheet: { flexGrow: 1, justifyContent: 'center', backgroundColor: colors.bg, paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.xl, gap: space.md },
  banner: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.primarySoft, borderRadius: radius.lg, padding: space.md },
  bannerText: { flex: 1, gap: 2 },
  bannerTitle: { fontSize: 15, fontWeight: '800', color: colors.ink },
  bannerSub: { fontSize: 12, color: colors.muted },
  qrBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center', padding: space.lg },
  qrSheet: { width: '100%', maxWidth: 360, backgroundColor: colors.surface, borderRadius: radius.xl, padding: space.xl, alignItems: 'center', gap: space.md },
  qrTitle: { fontSize: 18, fontWeight: '800', color: colors.ink },
  qrImage: { width: 240, height: 240, borderRadius: radius.md, backgroundColor: '#FFFFFF' },
  qrHint: { fontSize: 14, color: colors.muted, textAlign: 'center' },
  qrPrimary: { alignSelf: 'stretch', height: 50, borderRadius: radius.lg, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  qrPrimaryText: { fontSize: 16, fontWeight: '800', color: colors.onPrimary },
  qrClose: { height: 40, alignItems: 'center', justifyContent: 'center' },
  qrCloseText: { fontSize: 15, fontWeight: '700', color: colors.muted },
  presenceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: space.sm, gap: space.sm },
  presenceBtns: { flexDirection: 'row', gap: 6 },
  presenceBtn: { height: 32, paddingHorizontal: 12, borderRadius: radius.pill, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  presenceBtnOn: { backgroundColor: colors.primary },
  presenceBtnWarn: { backgroundColor: colors.danger },
  presenceText: { fontSize: 13, fontWeight: '700', color: colors.ink },
  presenceTextOn: { color: colors.onPrimary },
  feedbackBox: { marginTop: space.md, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.accentSoft, gap: 6 },
  feedbackTitle: { fontSize: 13, fontWeight: '800', color: colors.accent, marginBottom: 2 },
  feedbackRow: { flexDirection: 'row', justifyContent: 'space-between' },
  feedbackLabel: { fontSize: 14, color: colors.ink },
  feedbackCount: { fontSize: 14, fontWeight: '700', color: colors.ink },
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
  factSub: { fontSize: 12, color: colors.faint },

  progressBlock: { gap: space.sm },
  progressTrack: { height: 6, borderRadius: 3, backgroundColor: colors.chip, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: colors.primary, borderRadius: 3 },
  progressText: { fontSize: 13, color: colors.muted, fontWeight: '600' },

  heading: { fontSize: 12, fontWeight: '700', letterSpacing: 0.5, color: colors.muted, textTransform: 'uppercase', marginTop: space.md, marginLeft: 4 },
  card: { backgroundColor: colors.bg, borderRadius: radius.lg, padding: space.lg, gap: 4 },
  cardMain: { fontSize: 15, fontWeight: '700', color: colors.ink, lineHeight: 21 },
  cardSub: { fontSize: 13, color: colors.muted, lineHeight: 18 },
  cardLabel: { fontSize: 12, fontWeight: '700', letterSpacing: 0.5, color: colors.muted, textTransform: 'uppercase' },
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
  rosterName: { fontSize: 12, color: colors.muted, maxWidth: 56 },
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
  actionWhite: { backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.muted },
  actionOff: { opacity: 0.45 },
  actionText: { fontSize: 16, fontWeight: '700', color: colors.ink },
  actionTextPrimary: { color: colors.onPrimary },
  actionDanger: { color: colors.danger },
  pressed: { transform: [{ scale: 0.98 }] },
  ticketActions: { flexDirection: 'row', gap: space.sm, marginTop: space.md, flexWrap: 'wrap' },
  ticketAction: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: space.md, borderRadius: radius.pill, backgroundColor: colors.primarySoft },
  ticketActionText: { fontSize: 13, fontWeight: '700', color: colors.primary },
  pressedSoft: { opacity: 0.8 },
  ticketActionOn: { backgroundColor: colors.primary },
  ticketActionDanger: { backgroundColor: colors.accentSoft },
  ticketActionTextDanger: { color: colors.danger },
  ticketActionTextOn: { color: colors.onPrimary },
});
