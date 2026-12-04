import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api, ApiError } from '../api';
import { useSession } from '../session';
import { ScreenHeader } from '../components/ScreenHeader';
import { Toggle } from '../components/Toggle';
import { colors, radius, space, themedStyles } from '../theme';

type Choice = 'notifySparkUpdates' | 'notifyInvites' | 'notifyReminders' | 'notifyChat' | 'notifyFollows' | 'quietHours';

interface Row {
  key: Choice;
  label: string;
  hint: string;
}

const SECTIONS: { title: string; rows: Row[] }[] = [
  {
    title: 'Your Sparks',
    rows: [{ key: 'notifySparkUpdates', label: 'Requests and changes', hint: 'Someone asks to join, you are accepted or declined, a Spark changes or is cancelled, or you move off a waitlist.' }],
  },
  {
    title: 'Reminders',
    rows: [{ key: 'notifyReminders', label: 'Before a Spark starts', hint: 'A reminder a day, an hour and 15 minutes before a Spark starts, and a request to rate a Spark after it ends.' }],
  },
  {
    title: 'People',
    rows: [
      { key: 'notifyChat', label: 'Chat messages', hint: 'New messages in the chats of Sparks you are in.' },
      { key: 'notifyInvites', label: 'Invitations', hint: 'A host invites you to their Spark.' },
      { key: 'notifyFollows', label: 'New Sparks from people you follow', hint: 'When someone you follow hosts a Spark.' },
    ],
  },
  {
    title: 'Quiet',
    rows: [{ key: 'quietHours', label: 'Quiet hours', hint: 'No pushes at night. Everything still waits for you in the Inbox.' }],
  },
];

/** Choose which notifications reach your phone. Everything always stays in the Inbox. */
export function NotificationSettingsScreen() {
  const { me, refresh } = useSession();
  const [saving, setSaving] = useState<Choice | null>(null);

  if (!me) return null;

  const value = (key: Choice): boolean => {
    if (key === 'quietHours') return me.quietHours === true;
    return me[key] !== false;
  };

  async function set(key: Choice, on: boolean) {
    setSaving(key);
    try {
      await api('/me', { method: 'PATCH', body: { [key]: on } });
      await refresh();
    } catch (e) {
      Alert.alert('Could not save', e instanceof ApiError ? e.message : 'Try again in a moment.');
    } finally {
      setSaving(null);
    }
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Notifications" />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.lead}>Choose what reaches your phone. Turned-off notifications still appear in your Inbox.</Text>
        {SECTIONS.map((section) => (
          <View key={section.title} style={styles.section}>
            <Text style={styles.sectionTitle}>{section.title}</Text>
            <View style={styles.card}>
              {section.rows.map((row, i) => (
                <View key={row.key} style={[styles.row, i > 0 && styles.divider]}>
                  <View style={styles.rowText}>
                    <Text style={styles.label}>{row.label}</Text>
                    <Text style={styles.hint}>{row.hint}</Text>
                  </View>
                  <Toggle value={value(row.key)} onChange={(on) => void set(row.key, on)} label={row.label} />
                </View>
              ))}
            </View>
          </View>
        ))}
        {saving !== null && <Pressable disabled style={styles.saving}><Text style={styles.hint}>Saving…</Text></Pressable>}
      </ScrollView>
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, gap: space.lg, paddingBottom: space.xl },
  lead: { fontSize: 15, color: colors.muted, lineHeight: 21 },
  section: { gap: space.sm },
  sectionTitle: { fontSize: 13, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.4, marginLeft: space.xs },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  rowText: { flex: 1, gap: 3 },
  label: { fontSize: 16, fontWeight: '600', color: colors.ink },
  hint: { fontSize: 13, color: colors.muted, lineHeight: 18 },
  saving: { alignSelf: 'center' },
}));
