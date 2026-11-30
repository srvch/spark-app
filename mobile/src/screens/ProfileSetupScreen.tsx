import { useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { api, ApiError } from '../api';
import { useSession } from '../session';
import { InterestPicker } from '../components/InterestPicker';
import type { Category } from '../config';
import { colors, radius, space } from '../theme';

const GENDERS = [
  { key: 'woman', label: 'Woman' },
  { key: 'man', label: 'Man' },
  { key: 'non_binary', label: 'Non-binary' },
  { key: 'prefer_not', label: 'Prefer not to say' },
] as const;

/** Turns DD/MM/YYYY into YYYY-MM-DD, or null if it is not a day. The server checks it too. */
export function isoFromDayMonthYear(text: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text.trim());
  if (!m) return null;
  const [, d, mo, y] = m;
  const iso = `${y}-${mo}-${d}`;
  const parsed = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== iso ? null : iso;
}

/** Whether a birthday is at least 18 years ago today. */
export function isAdult(iso: string, now = new Date()): boolean {
  const [y, m, d] = iso.split('-').map(Number);
  const eighteen = new Date(Date.UTC(y + 18, m - 1, d));
  return eighteen.getTime() <= Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
}

/**
 * The first thing a new person does after signing in: the details Spark needs before they can join or host.
 * Name, birthday (18+), terms and a photo are required. Gender, a short bio and interests are optional.
 */
export function ProfileSetupScreen() {
  const insets = useSafeAreaInsets();
  const { me, refresh } = useSession();
  const [name, setName] = useState(me?.displayName ?? '');
  const [birthday, setBirthday] = useState('');
  const [gender, setGender] = useState<(typeof GENDERS)[number]['key'] | null>(null);
  const [terms, setTerms] = useState(false);
  const [avatar, setAvatar] = useState<string | null>(null);
  const [bio, setBio] = useState('');
  const [picked, setPicked] = useState<Category[]>((me?.interests ?? []) as Category[]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function pickPhoto() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setError('Allow photo access to add a profile photo.');
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 });
    if (picked.canceled || !picked.assets[0]) return;
    const small = await ImageManipulator.manipulateAsync(picked.assets[0].uri, [{ resize: { width: 512, height: 512 } }], {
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
    setError('');
    const iso = isoFromDayMonthYear(birthday);
    if (!name.trim()) return setError('Add your name');
    if (!iso) return setError('Enter your birthday as DD/MM/YYYY');
    if (!isAdult(iso)) return setError('You must be 18 or older to use Spark');
    if (!terms) return setError('Accept the terms to continue');
    if (!avatar) return setError('Add a profile photo');
    setBusy(true);
    try {
      await api('/me', {
        method: 'PATCH',
        body: {
          displayName: name.trim(),
          dateOfBirth: iso,
          acceptTerms: true,
          avatar,
          onboarded: true,
          interests: picked,
          bio: bio.trim(),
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
    <ScrollView style={styles.screen} contentContainerStyle={[styles.content, { paddingTop: insets.top + space.xl, paddingBottom: insets.bottom + space.xl }]}>
      <Text style={styles.title}>Set up your profile</Text>
      <Text style={styles.lead}>People see your photo, first name and age range. Your birthday stays private.</Text>

      <Pressable onPress={() => void pickPhoto()} accessibilityRole="button" accessibilityLabel="Add a profile photo" style={styles.photo}>
        {avatar ? <Image source={{ uri: avatar }} style={styles.photoImage} /> : <Ionicons name="camera-outline" size={32} color={colors.primary} />}
      </Pressable>
      <Text style={styles.hint}>{avatar ? 'Tap to change' : 'Add a photo (required)'}</Text>

      <Text style={styles.label}>Your name</Text>
      <TextInput value={name} onChangeText={setName} maxLength={40} placeholder="First name" placeholderTextColor={colors.faint} style={styles.input} accessibilityLabel="Your name" />

      <Text style={styles.label}>Birthday</Text>
      <TextInput
        value={birthday}
        onChangeText={setBirthday}
        placeholder="DD/MM/YYYY"
        placeholderTextColor={colors.faint}
        keyboardType="number-pad"
        maxLength={10}
        style={styles.input}
        accessibilityLabel="Your birthday"
      />
      <Text style={styles.hint}>You must be 18 or older.</Text>

      <Text style={styles.label}>Gender (optional)</Text>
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

      <Text style={styles.label}>A line about you (optional)</Text>
      <TextInput value={bio} onChangeText={setBio} maxLength={160} multiline placeholder="What you enjoy" placeholderTextColor={colors.faint} style={[styles.input, styles.bio]} accessibilityLabel="Short bio" />

      <Text style={styles.label}>What are you into? (optional)</Text>
      <InterestPicker selected={picked} onToggle={toggleInterest} />

      <Pressable onPress={() => setTerms((t) => !t)} accessibilityRole="checkbox" accessibilityState={{ checked: terms }} style={styles.terms}>
        <Ionicons name={terms ? 'checkbox' : 'square-outline'} size={22} color={terms ? colors.primary : colors.muted} />
        <Text style={styles.termsText}>I am 18 or older, and I agree to the Spark terms and privacy policy.</Text>
      </Pressable>

      {error !== '' && <Text style={styles.error}>{error}</Text>}

      <Pressable onPress={() => void finish()} disabled={busy} accessibilityRole="button" style={[styles.primary, busy && styles.disabled]}>
        {busy ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.primaryText}>Continue</Text>}
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: space.xl, gap: space.sm },
  title: { fontSize: 28, fontWeight: '800', color: colors.ink, letterSpacing: -0.5 },
  lead: { fontSize: 15, color: colors.muted, lineHeight: 21, marginBottom: space.sm },
  photo: { alignSelf: 'center', width: 110, height: 110, borderRadius: 55, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', marginVertical: space.sm },
  photoImage: { width: 110, height: 110 },
  label: { fontSize: 13, fontWeight: '700', color: colors.muted, marginTop: space.md, letterSpacing: 0.3 },
  input: { backgroundColor: colors.surface, borderRadius: radius.md, paddingHorizontal: space.lg, height: 50, fontSize: 16, color: colors.ink },
  bio: { height: 80, paddingTop: space.md, textAlignVertical: 'top' },
  hint: { fontSize: 13, color: colors.faint },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: { paddingHorizontal: 14, height: 36, borderRadius: radius.pill, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  chipOn: { backgroundColor: colors.primary },
  chipText: { fontSize: 14, fontWeight: '600', color: colors.ink },
  chipTextOn: { color: colors.onPrimary },
  terms: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, marginTop: space.lg },
  termsText: { flex: 1, fontSize: 14, color: colors.ink, lineHeight: 20 },
  error: { fontSize: 14, color: colors.danger, marginTop: space.sm },
  primary: { height: 52, borderRadius: radius.lg, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginTop: space.md },
  primaryText: { fontSize: 16, fontWeight: '800', color: colors.onPrimary },
  disabled: { opacity: 0.5 },
});
