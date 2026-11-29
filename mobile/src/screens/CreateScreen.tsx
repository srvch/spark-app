import { Children, cloneElement, isValidElement, useEffect, useMemo, useRef, useState, type ElementRef, type ReactElement, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Location from 'expo-location';
import { api, ApiError } from '../api';
import { CATEGORIES, CATEGORY_LABEL, FALLBACK_LOCATION, type Category } from '../config';
import { isAllowed } from '../components/StartPicker';
import { ScreenHeader } from '../components/ScreenHeader';
import { Toggle } from '../components/Toggle';
import type { RootProps } from '../navigation';
import { colors, radius, space } from '../theme';

const DURATIONS = [30, 60, 90] as const;

/** Field rules from docs/mobile-features-design.md section 3. */
const NAME_MIN = 3;
const NAME_MAX = 80;
const NOTE_MAX = 500;
const VENUE_MIN = 2;
const VENUE_MAX = 200;
const ADDRESS_MAX = 200;
const AREA_MAX = 80;

type Problem = { key: 'name' | 'venue' | 'area' | 'when'; message: string };

/**
 * Start a Spark on one scroll. Compact cards: label on the left, the value or control on the right.
 * Start time keeps its own page, so the picker has room.
 */
export function CreateScreen({ navigation, route }: RootProps<'Create'>) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<Category>(route.params?.category ?? 'study');
  const [note, setNote] = useState('');
  const [area, setArea] = useState('');
  const [venue, setVenue] = useState('');
  const [address, setAddress] = useState('');
  const [duration, setDuration] = useState(60);
  const [capacity, setCapacity] = useState(6);
  const [approval, setApproval] = useState(false);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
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
    if (area.trim().length === 0) out.push({ key: 'area', message: 'Add the area' });
    if (venue.trim().length < VENUE_MIN) out.push({ key: 'venue', message: `Exact venue needs at least ${VENUE_MIN} characters` });
    if (!isAllowed(startsAt, new Date())) out.push({ key: 'when', message: 'Pick a start time within the next 24 hours' });
    return out;
  }, [title, area, venue, startsAt]);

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
          areaLabel: area.trim(),
          venueText: venue.trim(),
          address: address.trim(),
          lat: point.lat,
          lng: point.lng,
          startsAt: startsAt.toISOString(),
          durationMin: duration,
          capacity,
          joinMode: approval ? 'approval' : 'instant',
          audience: verifiedOnly ? 'verified' : 'everyone',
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
      <ScrollView ref={scrollRef} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Card error={shown('name')?.message} hint={nameCount > 60 ? `${nameCount}/${NAME_MAX}` : undefined}>
          <TextInput
            ref={nameRef}
            style={styles.nameInput}
            value={title}
            onChangeText={setTitle}
            onBlur={() => setTouched((t) => ({ ...t, name: true }))}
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

        <Card hint={`${note.length}/${NOTE_MAX} · Optional`}>
          <Text style={styles.noteLabel}>Note</Text>
          <TextInput
            style={styles.noteInput}
            value={note}
            onChangeText={setNote}
            placeholder="What to bring, or what the plan is"
            placeholderTextColor={colors.faint}
            multiline
            maxLength={NOTE_MAX}
            accessibilityLabel="Note for people joining"
          />
        </Card>

        <View onLayout={(e) => (whereY.current = e.nativeEvent.layout.y)}>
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
              style={styles.valueInput}
              value={address}
              onChangeText={setAddress}
              placeholder="Optional"
              placeholderTextColor={colors.faint}
              maxLength={ADDRESS_MAX}
              accessibilityLabel="Address"
            />
          </Row>
        </Section>
        </View>

        <Section label="When">
          <Row label="Starts" error={shown('when')?.message}>
            <Pressable onPress={() => navigation.navigate('StartTime', { value: startsAt.toISOString() })} accessibilityRole="button" style={styles.startBtn}>
              <Text style={styles.valueText}>{startLabel}</Text>
              <Text style={styles.chevron}>›</Text>
            </Pressable>
          </Row>
          <Row label="Length">
            <View style={styles.segment}>
              {DURATIONS.map((d) => (
                <Pressable key={d} onPress={() => setDuration(d)} accessibilityRole="button" accessibilityState={{ selected: d === duration }} style={[styles.seg, d === duration && styles.segOn]}>
                  <Text style={[styles.segText, d === duration && styles.segTextOn]}>{d}</Text>
                </Pressable>
              ))}
              <Pressable onPress={() => setDuration((d) => (DURATIONS.includes(d as (typeof DURATIONS)[number]) ? 120 : d))} accessibilityRole="button" accessibilityState={{ selected: !DURATIONS.includes(duration as (typeof DURATIONS)[number]) }} style={[styles.seg, !DURATIONS.includes(duration as (typeof DURATIONS)[number]) && styles.segOn]}>
                <Text style={[styles.segText, !DURATIONS.includes(duration as (typeof DURATIONS)[number]) && styles.segTextOn]}>{DURATIONS.includes(duration as (typeof DURATIONS)[number]) ? 'Custom' : `${duration}`}</Text>
              </Pressable>
            </View>
            {!DURATIONS.includes(duration as (typeof DURATIONS)[number]) && (
              <View style={styles.lengthRow}>
                <Text style={styles.rowLabel}>Length in 15-minute steps</Text>
                <View style={styles.stepper}>
                  <Pressable onPress={() => setDuration((d) => Math.max(30, d - 15))} accessibilityRole="button" accessibilityLabel="Shorter" style={styles.stepBtn}>
                    <Text style={styles.stepText}>−</Text>
                  </Pressable>
                  <Text style={styles.stepValue}>{duration}m</Text>
                  <Pressable onPress={() => setDuration((d) => Math.min(240, d + 15))} accessibilityRole="button" accessibilityLabel="Longer" style={styles.stepBtn}>
                    <Text style={styles.stepText}>+</Text>
                  </Pressable>
                </View>
              </View>
            )}
          </Row>
        </Section>

        <Section label="How many">
          <Row label="Max people">
            <View style={styles.stepper}>
              <Pressable onPress={() => setCapacity((c) => Math.max(2, c - 1))} accessibilityRole="button" accessibilityLabel="Fewer people" style={styles.stepBtn}>
                <Text style={styles.stepText}>−</Text>
              </Pressable>
              <Text style={styles.stepValue}>{capacity}</Text>
              <Pressable onPress={() => setCapacity((c) => Math.min(20, c + 1))} accessibilityRole="button" accessibilityLabel="More people" style={styles.stepBtn}>
                <Text style={styles.stepText}>+</Text>
              </Pressable>
            </View>
          </Row>
          <Row label="I approve who joins">
            <Toggle value={approval} onChange={setApproval} />
          </Row>
          <Row label="Repeat">
            <View style={styles.segment}>
              {([[0, 'Once'], [4, '4 wk'], [8, '8 wk'], [-1, 'Weekly']] as const).map(([v, l]) => (
                <Pressable key={v} onPress={() => setRepeatWeeks(v)} accessibilityRole="button" accessibilityState={{ selected: repeatWeeks === v }} style={[styles.seg, repeatWeeks === v && styles.segOn]}>
                  <Text style={[styles.segText, repeatWeeks === v && styles.segTextOn]}>{l}</Text>
                </Pressable>
              ))}
            </View>
          </Row>
          <Row label="Verified only">
            <Toggle value={verifiedOnly} onChange={setVerifiedOnly} />
          </Row>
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
        <Pressable
          onPress={submit}
          disabled={!ready || busy}
          accessibilityRole="button"
          style={({ pressed }) => [styles.cta, (!ready || busy) && styles.ctaOff, pressed && styles.pressed]}
        >
          <Text style={styles.ctaText}>{busy ? 'Creating…' : 'Create Spark'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** A white card. Errors and hints sit under its content. */
function Card({ children, error, hint }: { children: ReactNode; error?: string; hint?: string }) {
  return (
    <View style={[styles.card, error ? styles.cardError : undefined]}>
      {children}
      {error ? <Text style={styles.fieldError}>{error}</Text> : hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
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

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: space.xl, paddingTop: space.sm, gap: space.md, paddingBottom: 170 },
  section: { gap: space.xs },
  sectionLabel: { fontSize: 12, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5, marginLeft: 4 },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, paddingHorizontal: space.lg, paddingVertical: space.xs, gap: space.xs },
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
  rowControl: { flex: 1, alignItems: 'flex-end', justifyContent: 'center' },
  rowError: { fontSize: 13, fontWeight: '600', color: colors.danger, textAlign: 'right', paddingBottom: space.sm },
  noteLabel: { fontSize: 16, color: colors.ink, paddingTop: 10 },
  noteInput: { fontSize: 16, color: colors.ink, minHeight: 72, width: '100%', textAlignVertical: 'top', paddingTop: 6, paddingBottom: 4 },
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
  lengthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: space.sm },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  stepBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.chip, alignItems: 'center', justifyContent: 'center' },
  stepText: { fontSize: 18, fontWeight: '600', color: colors.ink },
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
