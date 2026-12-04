import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api, ApiError } from '../api';
import type { RootProps } from '../navigation';
import { fullWhen } from './SparkScreen';
import { usePlan } from '../plan';
import { colors, radius, space, themedStyles } from '../theme';
import { ScreenHeader } from '../components/ScreenHeader';

type Counts = { going: number; maybe: number; no: number };

/** Host tools for your Spark: counts and the things a host does, on a full screen with a back button. */
export function HostToolsScreen({ route, navigation }: RootProps<'HostTools'>) {
  const { id } = route.params;
  const { limits } = usePlan();
  const [title, setTitle] = useState(route.params.title ?? 'Your Spark');
  const [waitlist, setWaitlist] = useState(0);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [spark, setSpark] = useState<{ title: string; startsAt: string; endsAt: string; status: string } | null>(null);

  useEffect(() => {
    void api<{ title: string; startsAt: string; endsAt: string; status: string; waitlistCount?: number }>(`/sparks/${id}`)
      .then((d) => {
        setSpark(d);
        setTitle(d.title);
        setWaitlist(d.waitlistCount ?? 0);
      })
      .catch(() => undefined);
    void api<Counts>(`/sparks/${id}/rsvps`).then(setCounts).catch(() => setCounts(null));
  }, [id]);

  function message() {
    navigation.navigate('Chat', { id, title });
  }

  async function invite() {
    if (!spark) return;
    try {
      const { url } = await api<{ url: string }>(`/sparks/${id}/invite-link`, { method: 'POST' });
      await Share.share({ message: `${spark.title} · ${fullWhen(spark.startsAt, spark.endsAt)}\nReply here: ${url}` });
    } catch (e) {
      Alert.alert('Could not send the invitation', e instanceof ApiError ? e.message : 'Try again in a moment.');
    }
  }

  async function feature() {
    try {
      await api(`/sparks/${id}/feature`, { method: 'POST' });
      Alert.alert('Featured', 'Your Spark is featured for the next 24 hours.');
    } catch (e) {
      Alert.alert('Could not feature this Spark', e instanceof ApiError ? e.message : 'Try again in a moment.');
    }
  }

  function cancelSpark() {
    // The Spark asks for confirmation, so the cancel question stays in one place.
    navigation.navigate('Spark', { id, title, cancelPrompt: Date.now() });
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Host tools" />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.sub} numberOfLines={1}>{title}</Text>

        <View style={styles.stats}>
          <Stat label="Going" value={counts?.going ?? 0} />
          <Stat label="Maybe" value={counts?.maybe ?? 0} />
          <Stat label="Waitlist" value={waitlist} />
        </View>

        <Row icon="megaphone-outline" label="Message everyone" onPress={message} />
        <Row icon="mail-outline" label="Send invitation" onPress={() => void invite()} />
        <Row icon="person-outline" label="People going and requests" onPress={() => navigation.navigate('People', { id })} />
        <Row icon="people-outline" label="Who is interested" onPress={() => navigation.navigate('Interested', { id })} />
        {limits.featuredPerMonth > 0 && <Row icon="flash-outline" label="Feature this Spark" onPress={() => void feature()} />}

        {spark?.status === 'active' && (
          <Pressable onPress={cancelSpark} accessibilityRole="button" style={styles.cancel}>
            <Text style={styles.cancelText}>Cancel this Spark</Text>
          </Pressable>
        )}
      </ScrollView>
    </View>
  );
}

function Row({ icon, label, onPress }: { icon: React.ComponentProps<typeof Ionicons>['name']; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <Ionicons name={icon} size={20} color={colors.primary} />
      <Text style={styles.rowText}>{label}</Text>
      <Ionicons name="chevron-forward" size={18} color={colors.muted} />
    </Pressable>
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

const styles = themedStyles(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: space.xl },
  sub: { fontSize: 15, color: colors.muted, marginBottom: space.lg },
  stats: { flexDirection: 'row', gap: space.sm, marginBottom: space.md },
  stat: { flex: 1, alignItems: 'center', paddingVertical: space.md, borderRadius: radius.lg, backgroundColor: colors.surface },
  statValue: { fontSize: 22, fontWeight: '800', color: colors.ink },
  statLabel: { fontSize: 12, fontWeight: '600', color: colors.muted, marginTop: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, paddingHorizontal: space.lg, marginBottom: space.sm, borderRadius: radius.lg, backgroundColor: colors.surface },
  rowText: { flex: 1, fontSize: 16, fontWeight: '600', color: colors.ink },
  pressed: { opacity: 0.6 },
  cancel: { alignSelf: 'center', paddingVertical: space.md, marginTop: space.lg },
  cancelText: { fontSize: 15, fontWeight: '700', color: colors.danger },
}));
