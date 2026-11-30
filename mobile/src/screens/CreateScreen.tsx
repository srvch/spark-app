import { Children, cloneElement, isValidElement, useEffect, useMemo, useRef, useState, type ElementRef, type ReactElement, type ReactNode } from 'react';
import { Alert, Animated, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Location from 'expo-location';
import { api, ApiError } from '../api';
import { CATEGORIES, CATEGORY_LABEL, FALLBACK_LOCATION, type Category } from '../config';
import { isAllowed } from '../components/StartPicker';
import { usePlan } from '../plan';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { ScreenHeader } from '../components/ScreenHeader';
import { Toggle } from '../components/Toggle';
import { useSession } from '../session';
import type { RootProps } from '../navigation';
import { DurationSlider } from '../components/DurationSlider';
import { SlideToCreate } from '../components/SlideToCreate';
import { CreateProgress } from '../components/CreateProgress';
import { colors, radius, space } from '../theme';


/** Field rules from docs/mobile-features-design.md section 3. */
const NAME_MIN = 3;
const NAME_MAX = 80;
const NOTE_MAX = 500;
const VENUE_MIN = 2;
// The four things that must be right before a Spark can be created: name, area, venue, start time.
const REQUIRED_COUNT = 4;
const VENUE_MAX = 200;
const ADDRESS_MAX = 200;
const AREA_MAX = 80;

type Problem = { key: 'name' | 'venue' | 'area' | 'when' | 'link' | 'audience'; message: string };

/**
 * Start a Spark on one scroll. Compact cards: label on the left, the value or control on the right.
 * Start time keeps its own page, so the picker has room.
 */
/** Shows a length as "2 h 30 min", "1 h", or "45 min". */
function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h && m) return `${h} h ${m} min`;
  if (h) return `${h} h`;
  return `${minutes} min`;
}

export function CreateScreen({ navigation, route }: RootProps<'Create'>) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<Category>(route.params?.category ?? 'study');
  const [note, setNote] = useState('');
  const [area, setArea] = useState('');
  const [venue, setVenue] = useState('');
  // An online Spark is a video call: no area or venue, just a meeting link.
  const [online, setOnline] = useState(false);
  const [meetingUrl, setMeetingUrl] = useState('');
  const [address, setAddress] = useState('');
  const [duration, setDuration] = useState(60);
  const [capacity, setCapacity] = useState(5);
  const [approval, setApproval] = useState(false);
  // Who can join: everyone, verified members only, or women only (hosted by a woman, shown to women).
  const [audience, setAudience] = useState<'everyone' | 'verified' | 'women_only'>('everyone');
  const { me } = useSession();
  // 0 = once; 4, 8, 12 = repeat weekly for that many weeks; -1 = weekly until the host stops it
  const [repeatWeeks, setRepeatWeeks] = useState(0);
  const [point, setPoint] = useState(FALLBACK_LOCATION);
  const [startsAt, setStartsAt] = useState(() => {
    const d = new Date(Date.now() + 2 * 3_600_000);
    d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0);
    return d;
  });
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [cover, setCover] = useState<string | null>(null);
  const { limits, isPro } = usePlan();
  const [nameFocused, setNameFocused] = useState(false);
  const [noteFocused, setNoteFocused] = useState(false);

  const nameRef = useRef<ElementRef<typeof TextInput>>(null);
  const scrollRef = useRef<ElementRef<typeof ScrollView>>(null);
  const whereY = useRef(0);
  const venueRef = useRef<ElementRef<typeof TextInput>>(null);

  useEffect(() => {
    const picked = route.params?.startsAt;
    if (picked) setStartsAt(new Date(picked));
  }, [route.params?.startsAt]);

  // The Area screen hands back the chosen place.
  useEffect(() => {
    const place = route.params?.place;
    if (!place) return;
    setArea(place.name);
    setPoint({ lat: place.lat, lng: place.lng });
  }, [route.params?.place]);

  // Area comes from the phone's location when it is allowed. The host can still edit it.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (perm.status !== 'granted') {
          if (!cancelled) setArea((a) => a || 'Bengaluru');
          return;
        }
        const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        const next = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        const [place] = await Location.reverseGeocodeAsync({ latitude: next.lat, longitude: next.lng });
        if (cancelled) return;
        setPoint(next);
        setArea(place?.district ?? place?.city ?? place?.subregion ?? 'Nearby');
      } catch {
        if (!cancelled) setArea((a) => a || 'Bengaluru');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const problems = useMemo<Problem[]>(() => {
    const out: Problem[] = [];
    if (title.trim().length < NAME_MIN) out.push({ key: 'name', message: `Name needs at least ${NAME_MIN} characters` });
    if (online) {
      if (!/^https:\/\/\S+/.test(meetingUrl.trim())) out.push({ key: 'link', message: 'Paste a Google Meet, Zoom or Teams link' });
    } else {
      if (area.trim().length === 0) out.push({ key: 'area', message: 'Add the area' });
      if (venue.trim().length < VENUE_MIN) out.push({ key: 'venue', message: `Exact venue needs at least ${VENUE_MIN} characters` });
    }
    if (audience === 'women_only' && me?.gender !== 'woman') {
      out.push({ key: 'audience', message: 'Only women can host a women-only Spark' });
    }
    if (!isAllowed(startsAt, new Date(), limits.leadMs)) {
      out.push({ key: 'when', message: `Pick a start time within the next ${limits.leadMs > 24 * 3_600_000 ? '7 days' : '24 hours'}` });
    }
    return out;
  }, [title, area, venue, startsAt, online, meetingUrl, audience, me?.gender]);

  /** Show a field's message once the field was left, or after a submit attempt. */
  const shown = (key: Problem['key']) => problems.find((p) => p.key === key && (touched[key] || submitted));
  const ready = problems.length === 0;

  function jumpToFirst() {
    const first = problems[0];
    if (!first) return;
    setSubmitted(true);
    if (first.key === 'name') nameRef.current?.focus();
    if (first.key === 'area') navigation.navigate('AreaPicker', { target: 'create', current: area });
    if (first.key === 'venue') venueRef.current?.focus();
  }

  // Host Pro: a cover picture, shrunk to a small JPEG so it stays light to send and show.
  async function pickCover() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Photos are off', 'Allow photo access in Settings to choose a cover picture.');
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [16, 9], quality: 1 });
    if (picked.canceled || !picked.assets[0]) return;
    const small = await ImageManipulator.manipulateAsync(picked.assets[0].uri, [{ resize: { width: 720 } }], {
      compress: 0.6,
      format: ImageManipulator.SaveFormat.JPEG,
      base64: true,
    });
    if (small.base64) setCover(`data:image/jpeg;base64,${small.base64}`);
  }

  async function submit() {
    setSubmitted(true);
    if (!ready || busy) return;
    setError('');
    setBusy(true);
    try {
      const { id } = await api<{ id: string }>('/sparks', {
        method: 'POST',
        body: {
          title: title.trim(),
          description: note.trim(),
          category,
          format: online ? 'online' : 'in_person',
          areaLabel: online ? 'Online' : area.trim(),
          venueText: online ? '' : venue.trim(),
          address: online ? '' : address.trim(),
          ...(online ? { meetingUrl: meetingUrl.trim() } : {}),
          lat: point.lat,
          lng: point.lng,
          startsAt: startsAt.toISOString(),
          durationMin: duration,
          capacity,
          joinMode: approval ? 'approval' : 'instant',
          audience,
          ...(cover ? { cover } : {}),
          ...(repeatWeeks === 0 ? {} : { repeat: repeatWeeks === -1 ? { every: 'week' } : { every: 'week', times: repeatWeeks } }),
        },
      });
      navigation.replace('Spark', { id, title: title.trim(), justCreated: true });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not create the Spark. Your details are still here.');
    } finally {
      setBusy(false);
    }
  }

  const startLabel = `${startsAt.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}, ${startsAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
  const nameCount = title.trim().length;

  return (
    <View style={styles.screen}>
      <ScreenHeader title="New Spark" />
      <CreateProgress done={(online ? 3 : REQUIRED_COUNT) - problems.length} total={online ? 3 : REQUIRED_COUNT} label="Ready to create" />
      <ScrollView ref={scrollRef} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Card focused={nameFocused} error={shown('name')?.message} hint={nameCount > 60 ? `${nameCount}/${NAME_MAX}` : undefined}>
          <TextInput
            ref={nameRef}
            style={styles.nameInput}
            value={title}
            onChangeText={setTitle}
            onFocus={() => setNameFocused(true)}
            onBlur={() => {
              setNameFocused(false);
              setTouched((t) => ({ ...t, name: true }));
            }}
            placeholder="Name your Spark"
            placeholderTextColor={colors.faint}
            maxLength={NAME_MAX}
            accessibilityLabel="Spark name"
          />
        </Card>

        <View style={styles.pills}>
          {CATEGORIES.map((c) => (
            <Pressable
              key={c}
              onPress={() => setCategory(c)}
              accessibilityRole="button"
              accessibilityState={{ selected: c === category }}
              style={[styles.pill, c === category && styles.pillOn]}
            >
              <Text style={[styles.pillText, c === category && styles.pillTextOn]}>{CATEGORY_LABEL[c]}</Text>
            </Pressable>
          ))}
        </View>

        <Card focused={noteFocused} hint={`${note.length}/${NOTE_MAX} · Optional`}>
          <Text style={styles.noteLabel}>Note</Text>
          <TextInput
            style={styles.noteInput}
            value={note}
            onChangeText={setNote}
            onFocus={() => setNoteFocused(true)}
            onBlur={() => setNoteFocused(false)}
            placeholder="What to bring, or what the plan is"
            placeholderTextColor={colors.faint}
            multiline
            maxLength={NOTE_MAX}
            accessibilityLabel="Note for people joining"
          />
        </Card>

        <View onLayout={(e) => (whereY.current = e.nativeEvent.layout.y)}>
        {isPro && (
          <Section label="Cover">
            <Pressable onPress={() => void pickCover()} accessibilityRole="button" style={styles.coverRow}>
              <Text style={styles.rowLabel}>{cover ? 'Change cover picture' : 'Add a cover picture'}</Text>
              <Text style={styles.valueText}>{cover ? 'Added' : 'Optional'}</Text>
            </Pressable>
          </Section>
        )}

        <Section label="Format">
          <View style={styles.formatRow}>
            <Pressable onPress={() => setOnline(false)} accessibilityRole="button" accessibilityState={{ selected: !online }} style={[styles.formatChip, !online && styles.formatChipOn]}>
              <Text style={[styles.formatText, !online && styles.formatTextOn]}>In person</Text>
            </Pressable>
            <Pressable onPress={() => setOnline(true)} accessibilityRole="button" accessibilityState={{ selected: online }} style={[styles.formatChip, online && styles.formatChipOn]}>
              <Text style={[styles.formatText, online && styles.formatTextOn]}>Online</Text>
            </Pressable>
          </View>
        </Section>

        {!online && (
        <Section label="Where">
          <Row label="Area" error={shown('area') ? 'Add the area' : undefined}>
            <Pressable onPress={() => navigation.navigate('AreaPicker', { target: 'create', current: area })} accessibilityRole="button" accessibilityLabel="Choose area" style={styles.startBtn}>
              <Text style={area ? styles.valueText : styles.emptyText} numberOfLines={1}>{area || 'Choose area'}</Text>
              <Text style={styles.chevron}>›</Text>
            </Pressable>
          </Row>
          <Row label="Exact venue" error={shown('venue')?.message}>
            <TextInput
              ref={venueRef}
              style={styles.valueInput}
              value={venue}
              onChangeText={setVenue}
              onBlur={() => setTouched((t) => ({ ...t, venue: true }))}
              placeholder="Add a venue"
              placeholderTextColor={colors.faint}
              maxLength={VENUE_MAX}
              accessibilityLabel="Exact venue"
            />
          </Row>
          <Row label="Address">
            <TextInput
              style={[styles.valueInput, styles.inlineBox]}
              value={address}
              onChangeText={setAddress}
              placeholder="Optional"
              placeholderTextColor={colors.faint}
              maxLength={ADDRESS_MAX}
              accessibilityLabel="Address"
            />
          </Row>
        </Section>
        )}

        {online && (
        <Section label="Meeting">
          <Row label="Link" error={shown('link')?.message}>
            <TextInput
              style={styles.valueInput}
              value={meetingUrl}
              onChangeText={setMeetingUrl}
              onBlur={() => setTouched((t) => ({ ...t, link: true }))}
              placeholder="Paste a Meet or Zoom link"
              placeholderTextColor={colors.faint}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              accessibilityLabel="Meeting link"
            />
          </Row>
          <Text style={styles.placeNote}>The link is shown to people who join, close to the start time.</Text>
        </Section>
        )}
        </View>

        <Section label="When">
          <Row label="Starts" error={shown('when')?.message}>
            <Pressable onPress={() => navigation.navigate('StartTime', { value: startsAt.toISOString() })} accessibilityRole="button" style={styles.startBtn}>
              <Text style={styles.valueText}>{startLabel}</Text>
              <Text style={styles.chevron}>›</Text>
            </Pressable>
          </Row>
          <Row label="Duration">
            <Text style={styles.valueText}>{formatDuration(duration)}</Text>
          </Row>
          <DurationSlider value={duration} onChange={setDuration} />
        </Section>

        <Section label="How many">
          <Row label="Max people">
            <View style={styles.stepper}>
              <Pressable onPress={() => setCapacity((c) => Math.max(2, c - 1))} accessibilityRole="button" accessibilityLabel="Fewer people" style={styles.stepBtn}>
                <Text style={styles.stepText}>−</Text>
              </Pressable>
              <Text style={styles.stepValue}>{capacity}</Text>
              <Pressable onPress={() => setCapacity((c) => Math.min(limits.capacity, c + 1))} accessibilityRole="button" accessibilityLabel="More people" style={styles.stepBtn}>
                <Text style={styles.stepText}>+</Text>
              </Pressable>
            </View>
          </Row>
          <Row label="I approve who joins">
            <Toggle value={approval} onChange={setApproval} />
          </Row>
        </Section>

        <Section label="Options">
          <Row label="Repeat every week">
            <Toggle value={repeatWeeks !== 0} onChange={(on) => setRepeatWeeks(on ? -1 : 0)} />
          </Row>
          {repeatWeeks !== 0 && <Text style={styles.stepHint}>Keeps going every week until you cancel it.</Text>}
          <View style={styles.audienceBlock}>
            <Text style={styles.audienceLabel}>Who can join</Text>
            <View style={styles.formatRow}>
              {(me?.gender === 'woman' ? (['everyone', 'verified', 'women_only'] as const) : (['everyone', 'verified'] as const)).map((a) => (
                <Pressable key={a} onPress={() => setAudience(a)} accessibilityRole="button" accessibilityState={{ selected: audience === a }} style={[styles.formatChip, audience === a && styles.formatChipOn]}>
                  <Text style={[styles.formatText, audience === a && styles.formatTextOn]}>{a === 'everyone' ? 'Everyone' : a === 'verified' ? 'Verified' : 'Women only'}</Text>
                </Pressable>
              ))}
            </View>
            {audience === 'women_only' && <Text style={styles.stepHint}>Joiners need a profile photo.</Text>}
          </View>
        </Section>

        {error !== '' && (
          <Text style={styles.error} accessibilityRole="alert">
            {error}
          </Text>
        )}
      </ScrollView>

      <View style={styles.bar}>
        {submitted && problems.length > 0 && (
          <Pressable onPress={jumpToFirst} accessibilityRole="button" style={styles.summary}>
            <Text style={styles.summaryText}>{problems.length === 1 ? '1 thing to fix' : `${problems.length} things to fix`} · Tap to fix</Text>
          </Pressable>
        )}
        <SlideToCreate label="Slide to create Spark" busyLabel="Creating…" successLabel="Spark created" disabled={!ready} busy={busy} onConfirm={() => void submit()} />
      </View>
    </View>
  );
}

/** A white card. Errors and hints sit under its content. */
function Card({ children, error, hint, focused = false }: { children: ReactNode; error?: string; hint?: string; focused?: boolean }) {
  // The border fades to green while the field is focused, and back when it isn't.
  const focus = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(focus, { toValue: focused ? 1 : 0, duration: 180, useNativeDriver: false }).start();
  }, [focused]);
  const borderColor = focus.interpolate({ inputRange: [0, 1], outputRange: ['rgba(14,140,106,0)', colors.primary] });
  return (
    <Animated.View style={[styles.card, styles.focusBox, { borderColor }, error ? styles.cardError : undefined]}>
      {children}
      {error ? <Text style={styles.fieldError}>{error}</Text> : hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </Animated.View>
  );
}

/** A labelled group of rows in one card. */
function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionLabel}>{label}</Text>
      <View style={styles.card}>
        {Children.map(children, (child, i) => (isValidElement(child) ? cloneElement(child as ReactElement<{ first?: boolean }>, { first: i === 0 }) : child))}
      </View>
    </View>
  );
}

/** One row: the label on the left, its control on the right, with a divider above every row but the first. */
function Row({ label, children, error, first }: { label: string; children: ReactNode; error?: string; first?: boolean }) {
  return (
    <View style={[styles.rowWrap, !first && styles.rowDivider]}>
      <View style={styles.row}>
        <Text style={styles.rowLabel}>{label}</Text>
        <View style={styles.rowControl}>{children}</View>
      </View>
      {error ? <Text style={styles.rowError}>{error}</Text> : null}
    </View>
  );
}

/** What a host can say a Spark is good for. Shown on the Spark, so people can plan. */
export const ACCESS_OPTIONS = [
  { key: 'step_free', label: 'Step-free access' },
  { key: 'wheelchair', label: 'Wheelchair friendly' },
  { key: 'quiet', label: 'Quiet' },
  { key: 'loud', label: 'Lively and loud' },
  { key: 'pet_friendly', label: 'Pet friendly' },
  { key: 'low_light', label: 'Low light' },
  { key: 'parking', label: 'Parking nearby' },
] as const;

const styles = StyleSheet.create({
  accessWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  accessChip: { paddingHorizontal: 12, height: 36, borderRadius: radius.pill, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  accessChipOn: { backgroundColor: colors.primary },
  accessText: { fontSize: 13, fontWeight: '700', color: colors.ink },
  accessTextOn: { color: colors.onPrimary },
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: space.xl, paddingTop: space.sm, gap: space.md, paddingBottom: 170 },
  section: { gap: space.xs },
  sectionLabel: { fontSize: 12, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5, marginLeft: 4 },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, paddingHorizontal: space.lg, paddingVertical: space.xs, gap: space.xs },
  focusBox: { borderWidth: 1.5 },
  inlineBox: { borderRadius: radius.md, paddingHorizontal: space.sm, paddingVertical: 4 },
  formatRow: { flexDirection: 'row', gap: space.sm, paddingVertical: space.sm },
  formatChip: { flex: 1, height: 40, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.chip },
  formatChipOn: { backgroundColor: colors.primary },
  formatText: { fontSize: 15, fontWeight: '700', color: colors.inkSoft },
  formatTextOn: { color: colors.onPrimary },
  audienceBlock: { paddingVertical: space.sm, gap: space.xs },
  audienceLabel: { fontSize: 15, fontWeight: '600', color: colors.ink },
  cardError: { borderWidth: 1, borderColor: colors.danger },
  nameInput: { fontSize: 17, fontWeight: '600', color: colors.ink, minHeight: 44, paddingVertical: 10, letterSpacing: -0.2 },
  fieldError: { fontSize: 13, fontWeight: '600', color: colors.danger, paddingBottom: space.sm },
  hint: { fontSize: 12, color: colors.muted, paddingBottom: space.sm },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  pill: { paddingHorizontal: space.lg, height: 38, borderRadius: radius.pill, backgroundColor: colors.surface, justifyContent: 'center' },
  pillOn: { backgroundColor: colors.primary },
  pillText: { fontSize: 14, fontWeight: '600', color: colors.inkSoft },
  pillTextOn: { color: colors.onPrimary },
  rowWrap: {},
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md, minHeight: 50, paddingVertical: 10 },
  rowLabel: { fontSize: 16, color: colors.ink },
  coverRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 14 },
  rowControl: { flex: 1, alignItems: 'flex-end', justifyContent: 'center' },
  rowError: { fontSize: 13, fontWeight: '600', color: colors.danger, textAlign: 'right', paddingBottom: space.sm },
  noteLabel: { fontSize: 16, color: colors.ink, paddingTop: 6 },
  noteInput: { fontSize: 16, color: colors.ink, minHeight: 44, width: '100%', textAlignVertical: 'top', paddingTop: 4, paddingBottom: 2 },
  valueInput: { fontSize: 16, fontWeight: '600', color: colors.ink, textAlign: 'right', width: '100%', paddingVertical: 6 },
  valueText: { fontSize: 16, fontWeight: '600', color: colors.ink, flexShrink: 1 },
  emptyText: { fontSize: 16, color: colors.faint, flexShrink: 1 },
  startBtn: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  chevron: { fontSize: 20, color: colors.faint, marginTop: -2 },
  segment: { flexDirection: 'row', backgroundColor: colors.chip, borderRadius: radius.md, padding: 3, gap: 3 },
  seg: { minWidth: 46, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  segOn: { backgroundColor: colors.surface },
  segText: { fontSize: 13, fontWeight: '600', color: colors.muted },
  segTextOn: { color: colors.ink },
  lengthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: space.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  stepHint: { flex: 1, fontSize: 14, color: colors.muted, paddingRight: space.sm },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  stepBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.chip, alignItems: 'center', justifyContent: 'center' },
  stepText: { fontSize: 18, fontWeight: '600', color: colors.ink },
  stepValueWrap: { flexDirection: 'row', alignItems: 'baseline', gap: 2 },
  stepInput: { minWidth: 56, paddingVertical: 4, paddingHorizontal: 6, borderRadius: 10, backgroundColor: colors.bg, textAlign: 'center', fontSize: 17, fontWeight: '800', color: colors.ink },
  stepUnit: { fontSize: 13, fontWeight: '700', color: colors.muted },
  stepValue: { fontSize: 17, fontWeight: '800', color: colors.ink, minWidth: 22, textAlign: 'center' },
  toggle: { width: 51, height: 31, borderRadius: 16, padding: 2, backgroundColor: colors.chip, justifyContent: 'center' },
  toggleOn: { backgroundColor: colors.primary },
  knob: { width: 27, height: 27, borderRadius: 14, backgroundColor: '#FFFFFF', shadowColor: colors.dark, shadowOpacity: 0.15, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } },
  knobOn: { alignSelf: 'flex-end' },
  placeRow: { paddingVertical: 12, gap: 2 },
  placeName: { fontSize: 16, fontWeight: '600', color: colors.ink },
  placeLabel: { fontSize: 13, color: colors.muted },
  placeNote: { fontSize: 13, color: colors.muted, paddingVertical: 12 },
  error: { fontSize: 13, color: colors.danger, marginTop: space.sm },
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: space.lg, paddingBottom: 34, gap: space.sm, backgroundColor: colors.bg },
  summary: { alignSelf: 'center', paddingHorizontal: space.lg, height: 32, borderRadius: radius.pill, backgroundColor: '#FBE9E7', justifyContent: 'center' },
  summaryText: { color: colors.danger, fontSize: 13, fontWeight: '700' },
  cta: { height: 54, borderRadius: radius.lg, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  ctaOff: { opacity: 0.4 },
  ctaText: { color: colors.onPrimary, fontSize: 17, fontWeight: '700' },
  pressed: { transform: [{ scale: 0.98 }] },
});
