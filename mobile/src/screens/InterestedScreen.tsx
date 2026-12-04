import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { api, ApiError } from '../api';
import { ScreenHeader } from '../components/ScreenHeader';
import type { RootProps } from '../navigation';
import { colors, radius, space, themedStyles } from '../theme';

type Person = { userId: string; displayName: string | null; verified: boolean; createdAt: string };

/** For hosts: people who tapped "I'm interested". Invite someone to send them a short invitation. */
export function InterestedScreen({ route }: RootProps<'Interested'>) {
  const { id } = route.params;
  const [people, setPeople] = useState<Person[] | null>(null);
  const [error, setError] = useState('');
  const [invited, setInvited] = useState<Set<string>>(new Set());

  useEffect(() => {
    api<{ interested: Person[] }>(`/sparks/${id}/interested`)
      .then((r) => setPeople(r.interested))
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load this list'));
  }, [id]);

  async function invite(p: Person) {
    try {
      await api(`/sparks/${id}/interested/${p.userId}/invite`, { method: 'POST' });
      setInvited((prev) => new Set(prev).add(p.userId));
    } catch (e) {
      Alert.alert('Could not invite', e instanceof ApiError ? e.message : 'Try again in a moment.');
    }
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Interested" />
      {people === null && error === '' ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={people ?? []}
          keyExtractor={(p) => p.userId}
          contentContainerStyle={styles.list}
          ListHeaderComponent={error ? <Text style={styles.error}>{error}</Text> : undefined}
          ListEmptyComponent={<Text style={styles.empty}>No one has shown interest yet. Share your Spark to bring people in.</Text>}
          renderItem={({ item }) => {
            const sent = invited.has(item.userId);
            return (
              <View style={styles.row}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>{(item.displayName ?? '?').slice(0, 1).toUpperCase()}</Text>
                </View>
                <View style={styles.who}>
                  <Text style={styles.name}>{item.displayName ?? 'Someone'}</Text>
                  {item.verified && <Text style={styles.sub}>Verified</Text>}
                </View>
                <Pressable onPress={() => void invite(item)} disabled={sent} accessibilityRole="button" style={[styles.invite, sent && styles.inviteSent]}>
                  <Text style={[styles.inviteText, sent && styles.inviteTextSent]}>{sent ? 'Invited' : 'Invite'}</Text>
                </Pressable>
              </View>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { padding: space.lg, gap: space.sm, paddingBottom: 40 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.md },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: colors.primary, fontWeight: '800' },
  who: { flex: 1 },
  name: { fontSize: 15, fontWeight: '700', color: colors.ink },
  sub: { fontSize: 12, color: colors.muted },
  invite: { height: 36, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: colors.primary, justifyContent: 'center' },
  inviteSent: { backgroundColor: colors.chip },
  inviteText: { color: colors.onPrimary, fontWeight: '700', fontSize: 13 },
  inviteTextSent: { color: colors.muted },
  error: { color: colors.danger, fontSize: 13 },
  empty: { color: colors.muted, textAlign: 'center', marginTop: 40, paddingHorizontal: space.xl, lineHeight: 22 },
}));
