import { useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { api, ApiError } from '../api';
import { useSession } from '../session';
import { InterestPicker } from '../components/InterestPicker';
import { WEB_URL, type Category } from '../config';
import { colors, radius, space, themedStyles } from '../theme';

const MIN_AGE = 18;
const GENDERS = [
  { key: 'woman', label: 'Woman' },
  { key: 'man', label: 'Man' },
  { key: 'non_binary', label: 'Non-binary' },
  { key: 'prefer_not', label: 'Prefer not to say' },
] as const;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Whether a birthday is at least 18 years ago today. */
export function isAdult(iso: string, now = new Date()): boolean {
  const [y, m, d] = iso.split('-').map(Number);
  const eighteen = new Date(Date.UTC(y + MIN_AGE, m - 1, d));
  return eighteen.getTime() <= Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
}

/** 14 Mar 1995, from YYYY-MM-DD. */
function shortDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

type StepKey = 'name' | 'birthday' | 'photo' | 'gender' | 'interests' | 'terms';
const STEPS: { key: StepKey; title: string; subtitle: string; optional: boolean }[] = [
  { key: 'name', title: 'What’s your first name?', subtitle: 'Other people see it on your Sparks.', optional: false },
  { key: 'birthday', title: 'When’s your birthday?', subtitle: 'You must be 18 or older. Others see only your age range.', optional: false },
  { key: 'photo', title: 'Add a photo', subtitle: 'Optional for now. A clear photo of your face helps people recognise you.', optional: true },
  { key: 'gender', title: 'How do you identify?', subtitle: 'Optional. You can skip this.', optional: true },
  { key: 'interests', title: 'What are you into?', subtitle: 'Optional. Pick a few. You can change them later.', optional: true },
  { key: 'terms', title: 'Almost there', subtitle: 'Accept the terms and your profile is ready.', optional: false },
];

/**
 * Profile setup, one question per screen. Name, birthday, photo and terms are required.
 * Gender and interests can be skipped. A short bio is added later from Profile.
 */
export function ProfileSetupScreen() {
  const insets = useSafeAreaInsets();
  const { me, refresh } = useSession();
  const [step, setStep] = useState(0);
  const [name, setName] = useState(me?.displayName ?? '');
  const [birthday, setBirthday] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [avatar, setAvatar] = useState<string | null>(null);
  const [gender, setGender] = useState<(typeof GENDERS)[number]['key'] | null>(null);
  const [picked, setPicked] = useState<Category[]>((me?.interests ?? []) as Category[]);
  const [terms, setTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // The picker opens around 25 years ago, and can't go past 18 years ago today.
  const now = new Date();
  const maxBirthday = new Date(Date.UTC(now.getUTCFullYear() - MIN_AGE, now.getUTCMonth(), now.getUTCDate()));
  const minBirthday = new Date(Date.UTC(1920, 0, 1));

  const current = STEPS[step];
  const last = step === STEPS.length - 1;

  /** Returns a problem with the current step, or '' when it is done. */
  function checkStep(): string {
    if (current.key === 'name' && !name.trim()) return 'Add your first name';
    if (current.key === 'birthday') {
      if (!birthday) return 'Pick your birthday';
      if (!isAdult(birthday)) return 'You must be 18 or older to use Spark';
    }
    if (current.key === 'terms' && !terms) return 'Accept the terms to finish';
    return '';
  }

  function next() {
    const problem = checkStep();
    setError(problem);
    if (!problem) {
      setPickerOpen(false);
      setStep((s) => Math.min(s + 1, STEPS.length - 1));
    }
  }

  function skip() {
    setError('');
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  }

  function back() {
    setError('');
    setPickerOpen(false);
    setStep((s) => Math.max(s - 1, 0));
  }

  async function pickPhoto() {
    setError('');
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setError('Allow photo access to add a profile photo.');
      return;
    }
    const chosen = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 });
    if (chosen.canceled || !chosen.assets[0]) return;
    const small = await ImageManipulator.manipulateAsync(chosen.assets[0].uri, [{ resize: { width: 512, height: 512 } }], {
      compress: 0.7,
      format: ImageManipulator.SaveFormat.JPEG,
      base64: true,
    });
    if (small.base64) setAvatar(`data:image/jpeg;base64,${small.base64}`);
  }

  function toggleInterest(c: Category) {
    setPicked((cur) => (cur.includes(c) ? cur.filter((x) => x !== c) : [...cur, c]));
  }

  async function finish() {
    const problem = checkStep();
    setError(problem);
    if (problem) return;
    setBusy(true);
    try {
      await api('/me', {
        method: 'PATCH',
        body: {
          displayName: name.trim(),
          dateOfBirth: birthday,
          acceptTerms: true,
          avatar,
          onboarded: true,
          interests: picked,
          ...(gender ? { gender } : {}),
        },
      });
      await refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not save your profile. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={[styles.screen, { paddingTop: insets.top + space.md }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.topRow}>
        {step > 0 ? (
          <Pressable onPress={back} disabled={busy} accessibilityRole="button" accessibilityLabel="Back" style={styles.iconBtn}>
            <Ionicons name="chevron-back" size={22} color={colors.ink} />
          </Pressable>
        ) : (
          <View style={styles.iconBtn} />
        )}
        <Text style={styles.count}>Question {step + 1} of {STEPS.length}</Text>
        {current.optional ? (
          <Pressable onPress={skip} disabled={busy} accessibilityRole="button" style={styles.skip}>
            <Text style={styles.skipText}>Skip</Text>
          </Pressable>
        ) : (
          <View style={styles.skip} />
        )}
      </View>

      <View style={styles.progress}>
        {STEPS.map((s, i) => (
          <View key={s.key} style={[styles.segment, i <= step && styles.segmentOn]} />
        ))}
      </View>

      <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>{current.title}</Text>
        <Text style={styles.subtitle}>{current.subtitle}</Text>

        {current.key === 'name' && (
          <TextInput
            value={name}
            onChangeText={setName}
            maxLength={40}
            autoFocus
            placeholder="Your first name"
            placeholderTextColor={colors.faint}
            style={styles.answer}
            accessibilityLabel="Your first name"
          />
        )}

        {current.key === 'birthday' && (
          <View style={styles.answerBlock}>
            <Pressable onPress={() => setPickerOpen(true)} accessibilityRole="button" accessibilityLabel="Pick your birthday" style={styles.answer}>
              <Text style={[styles.answerText, !birthday && styles.placeholder]}>{birthday ? shortDate(birthday) : 'Tap to pick'}</Text>
            </Pressable>
            {pickerOpen && (
              <DateTimePicker
                value={birthday ? new Date(`${birthday}T00:00:00Z`) : maxBirthday}
                mode="date"
                display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                maximumDate={maxBirthday}
                minimumDate={minBirthday}
                onChange={(_e: DateTimePickerEvent, date?: Date) => {
                  if (Platform.OS !== 'ios') setPickerOpen(false);
                  if (date) setBirthday(date.toISOString().slice(0, 10));
                }}
              />
            )}
          </View>
        )}

        {current.key === 'photo' && (
          <View style={styles.photoWrap}>
            <Pressable onPress={() => void pickPhoto()} accessibilityRole="button" accessibilityLabel="Choose a profile photo" style={styles.photo}>
              {avatar ? <Image source={{ uri: avatar }} style={styles.photoImage} /> : <Ionicons name="camera-outline" size={40} color={colors.primary} />}
            </Pressable>
            <Text style={styles.hint}>{avatar ? 'Tap the photo to change it' : 'Tap to choose a photo, or skip'}</Text>
          </View>
        )}

        {current.key === 'gender' && (
          <View style={styles.chips}>
            {GENDERS.map((g) => {
              const on = gender === g.key;
              return (
                <Pressable key={g.key} onPress={() => setGender(on ? null : g.key)} accessibilityRole="button" style={[styles.chip, on && styles.chipOn]}>
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>{g.label}</Text>
                </Pressable>
              );
            })}
          </View>
        )}

        {current.key === 'interests' && <InterestPicker selected={picked} onToggle={toggleInterest} />}

        {current.key === 'terms' && (
          <Pressable onPress={() => setTerms((t) => !t)} accessibilityRole="checkbox" accessibilityState={{ checked: terms }} style={styles.terms}>
            <Ionicons name={terms ? 'checkbox' : 'square-outline'} size={24} color={terms ? colors.primary : colors.muted} />
            <Text style={styles.termsText}>
              I am 18 or older, and I agree to the{' '}
              <Text style={styles.termsLink} onPress={() => void Linking.openURL(`${WEB_URL}/terms`)} accessibilityRole="link">Spark terms</Text>
              {' '}and{' '}
              <Text style={styles.termsLink} onPress={() => void Linking.openURL(`${WEB_URL}/privacy`)} accessibilityRole="link">privacy policy</Text>.
            </Text>
          </Pressable>
        )}
      </ScrollView>

      {error !== '' && <Text style={styles.error}>{error}</Text>}

      <View style={[styles.footer, { paddingBottom: insets.bottom + space.md }]}>
        <Pressable onPress={last ? () => void finish() : next} disabled={busy} accessibilityRole="button" style={[styles.next, busy && styles.disabled]}>
          {busy ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.nextText}>{last ? 'Finish' : 'Next'}</Text>}
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.lg },
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  count: { fontSize: 13, fontWeight: '700', color: colors.muted, letterSpacing: 0.3 },
  skip: { width: 56, height: 40, alignItems: 'flex-end', justifyContent: 'center' },
  skipText: { fontSize: 15, fontWeight: '700', color: colors.primary },
  progress: { flexDirection: 'row', gap: 6, paddingHorizontal: space.xl, marginTop: space.md },
  segment: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.border },
  segmentOn: { backgroundColor: colors.primary },
  body: { flex: 1 },
  bodyContent: { paddingHorizontal: space.xl, paddingTop: space.xl, paddingBottom: space.lg, gap: space.md },
  title: { fontSize: 30, fontWeight: '800', color: colors.ink, letterSpacing: -0.7, lineHeight: 36 },
  subtitle: { fontSize: 15, color: colors.muted, lineHeight: 21 },
  answerBlock: { gap: space.sm },
  answer: { height: 60, borderBottomWidth: 2, borderBottomColor: colors.primary, justifyContent: 'center', fontSize: 24, color: colors.ink, fontWeight: '700' },
  answerText: { fontSize: 24, fontWeight: '700', color: colors.ink },
  placeholder: { color: colors.faint },
  photoWrap: { alignItems: 'center', gap: space.md, paddingVertical: space.lg },
  photo: { width: 160, height: 160, borderRadius: 80, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  photoImage: { width: 160, height: 160 },
  hint: { fontSize: 14, color: colors.faint },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.sm },
  chip: { paddingHorizontal: 16, height: 44, borderRadius: radius.pill, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  chipOn: { backgroundColor: colors.primary },
  chipText: { fontSize: 15, fontWeight: '600', color: colors.ink },
  chipTextOn: { color: colors.onPrimary },
  terms: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, marginTop: space.sm },
  termsText: { flex: 1, fontSize: 15, color: colors.ink, lineHeight: 21 },
  termsLink: { color: colors.primary, fontWeight: '700', textDecorationLine: 'underline' },
  error: { fontSize: 14, color: colors.danger, textAlign: 'center', paddingHorizontal: space.xl, paddingBottom: space.sm },
  footer: { paddingHorizontal: space.xl, paddingTop: space.sm },
  next: { height: 56, borderRadius: radius.lg, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  nextText: { fontSize: 17, fontWeight: '800', color: colors.onPrimary },
  disabled: { opacity: 0.5 },
}));
