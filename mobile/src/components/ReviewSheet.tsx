import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View, TextInput } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, space, themedStyles } from '../theme';

/** What can go wrong. Only the host and admins see these, never the other attendees. */
export const ISSUE_OPTIONS = [
  { key: 'venue', label: 'Venue' },
  { key: 'timing', label: 'Timing' },
  { key: 'host', label: 'Host' },
  { key: 'people', label: 'People' },
  { key: 'safety', label: 'Safety' },
  { key: 'other', label: 'Other' },
] as const;

/** Rate a Spark after it ends: one to five stars, an optional note, and any issues (private to the host). */
export function ReviewSheet({ visible, busy, onSubmit, onClose }: { visible: boolean; busy: boolean; onSubmit: (rating: number, comment: string, issues: string[]) => void; onClose: () => void }) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [issues, setIssues] = useState<string[]>([]);
  const toggleIssue = (key: string) => setIssues((cur) => (cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key]));
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
      <View style={styles.sheet}>
        <View style={styles.grabber} />
        <Text style={styles.title}>How was it?</Text>
        <Text style={styles.sub}>Your rating helps people decide which Sparks to join.</Text>
        <View style={styles.stars}>
          {[1, 2, 3, 4, 5].map((n) => (
            <Pressable key={n} onPress={() => setRating(n)} accessibilityRole="button" accessibilityLabel={`${n} stars`} hitSlop={6}>
              <Ionicons name={n <= rating ? 'star' : 'star-outline'} size={36} color={n <= rating ? colors.primary : colors.faint} />
            </Pressable>
          ))}
        </View>
        <TextInput
          value={comment}
          onChangeText={setComment}
          placeholder="Anything to add? (optional)"
          placeholderTextColor={colors.faint}
          multiline
          maxLength={500}
          style={styles.input}
          accessibilityLabel="Your review"
        />
        <Text style={styles.issueTitle}>Did anything go wrong?</Text>
        <Text style={styles.issueHint}>Only the host and admins see this, never the other people who came.</Text>
        <View style={styles.issueRow}>
          {ISSUE_OPTIONS.map((o) => {
            const on = issues.includes(o.key);
            return (
              <Pressable key={o.key} onPress={() => toggleIssue(o.key)} accessibilityRole="checkbox" accessibilityState={{ checked: on }} style={[styles.issueChip, on && styles.issueChipOn]}>
                <Text style={[styles.issueText, on && styles.issueTextOn]}>{o.label}</Text>
              </Pressable>
            );
          })}
        </View>
        <Pressable
          onPress={() => rating > 0 && onSubmit(rating, comment.trim(), issues)}
          disabled={rating === 0 || busy}
          accessibilityRole="button"
          style={({ pressed }) => [styles.cta, (rating === 0 || busy) && styles.ctaOff, pressed && styles.pressed]}
        >
          <Text style={styles.ctaText}>{busy ? 'Sending…' : 'Submit review'}</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(14,23,20,0.35)' },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: space.xl, paddingBottom: 40, gap: space.sm, alignItems: 'stretch' },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.chip, marginBottom: space.sm },
  title: { fontSize: 20, fontWeight: '800', color: colors.ink, textAlign: 'center' },
  sub: { fontSize: 14, color: colors.muted, textAlign: 'center' },
  stars: { flexDirection: 'row', justifyContent: 'center', gap: space.sm, marginVertical: space.md },
  input: { backgroundColor: colors.bg, borderRadius: radius.md, padding: space.lg, minHeight: 80, textAlignVertical: 'top', fontSize: 15, color: colors.ink },
  cta: { height: 52, borderRadius: radius.lg, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginTop: space.sm },
  ctaOff: { opacity: 0.4 },
  ctaText: { color: colors.onPrimary, fontSize: 16, fontWeight: '700' },
  pressed: { transform: [{ scale: 0.98 }] },
  issueTitle: { fontSize: 15, fontWeight: '700', color: colors.ink, marginTop: space.sm },
  issueHint: { fontSize: 13, color: colors.muted },
  issueRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.xs },
  issueChip: { paddingHorizontal: 14, height: 34, borderRadius: radius.pill, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  issueChipOn: { backgroundColor: colors.primary },
  issueText: { fontSize: 14, fontWeight: '600', color: colors.ink },
  issueTextOn: { color: colors.onPrimary },
}));
