import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { api, ApiError } from '../api';
import { ScreenHeader } from '../components/ScreenHeader';
import { Celebration } from '../components/Celebration';
import { CATEGORY_LABEL, type Category } from '../config';
import { colors, radius, space, themedStyles } from '../theme';

type StampKey = Category | 'online';

interface Stamp {
  category: StampKey;
  count: number;
  firstAt: string | null;
}
interface Passport {
  stamps: Stamp[];
  collected: number;
  total: number;
  sparks: number;
}

const ICON: Record<StampKey, React.ComponentProps<typeof Ionicons>['name']> = {
  online: 'videocam-outline',
  study: 'book-outline',
  fitness: 'barbell-outline',
  cowork: 'laptop-outline',
  hobby: 'color-palette-outline',
  gaming: 'game-controller-outline',
  volunteer: 'heart-outline',
};

function stampName(key: StampKey): string {
  return key === 'online' ? 'Online' : CATEGORY_LABEL[key];
}

/** The Spark passport: one stamp per kind of Spark. Collected stamps are filled; the rest are waiting. */
export function PassportScreen() {
  const [passport, setPassport] = useState<Passport | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  // Milestones reached but not yet celebrated. The server remembers which ones were shown.
  const [unseen, setUnseen] = useState<string[]>([]);

  const load = useCallback(async () => {
    try {
      setError('');
      setPassport(await api<Passport>('/me/passport'));
      const m = await api<{ sparks: number; unseen: string[] }>('/me/milestones');
      setUnseen(m.unseen);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load your passport');
    } finally {
      setRefreshing(false);
    }
  }, []);

  function celebrated() {
    const keys = unseen;
    setUnseen([]);
    void api('/me/milestones/seen', { method: 'POST', body: { keys } }).catch(() => undefined);
  }

  /** "sparks_10" → "10 Sparks" */
  const milestoneTitle = (key: string) => `${key.replace('sparks_', '')} Sparks!`;

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Spark passport" />
      <Celebration
        visible={unseen.length > 0}
        title={unseen[0] ? milestoneTitle(unseen[0]) : ''}
        subtitle="A milestone on your Spark journey. Thank you for showing up."
        onDone={celebrated}
      />
      {!passport ? (
        error ? (
          <View style={styles.center}>
            <Text style={styles.error}>{error}</Text>
          </View>
        ) : (
          <View style={styles.center}>
            <ActivityIndicator color={colors.primary} />
          </View>
        )
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} tintColor={colors.primary} />}
        >
          <View style={styles.summary}>
            <Text style={styles.summaryBig}>{passport.collected} of {passport.total}</Text>
            <Text style={styles.summarySmall}>
              {passport.collected === passport.total ? 'Every stamp collected' : 'stamps collected'} · {passport.sparks} {passport.sparks === 1 ? 'Spark' : 'Sparks'} so far
            </Text>
          </View>

          <View style={styles.grid}>
            {passport.stamps.map((s) => {
              const got = s.count > 0;
              return (
                <View key={s.category} style={styles.cell} accessibilityLabel={`${stampName(s.category)}, ${got ? `${s.count} ${s.count === 1 ? 'Spark' : 'Sparks'}` : 'not yet'}`}>
                  <View style={[styles.stamp, got ? styles.stampOn : styles.stampOff]}>
                    <Ionicons name={ICON[s.category]} size={34} color={got ? colors.onPrimary : colors.faint} />
                    {got && (
                      <View style={styles.badge}>
                        <Text style={styles.badgeText}>×{s.count}</Text>
                      </View>
                    )}
                  </View>
                  <Text style={[styles.label, !got && styles.labelOff]}>{stampName(s.category)}</Text>
                  <Text style={styles.sub}>
                    {got && s.firstAt
                      ? `First on ${new Date(s.firstAt).toLocaleDateString([], { day: 'numeric', month: 'short' })}`
                      : 'Not yet'}
                  </Text>
                </View>
              );
            })}
          </View>

          <Text style={styles.hint}>Join a Spark, and go, to get its stamp. A stamp is added once the Spark has ended.</Text>
        </ScrollView>
      )}
    </View>
  );
}

const STAMP = 112;

const styles = themedStyles(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: space.xl, paddingBottom: space.xxl, gap: space.lg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  error: { fontSize: 15, color: colors.muted, textAlign: 'center' },
  summary: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.xl, alignItems: 'center', gap: 4 },
  summaryBig: { fontSize: 34, fontWeight: '800', color: colors.ink, letterSpacing: -0.8 },
  summarySmall: { fontSize: 14, color: colors.muted, textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: space.xl },
  cell: { width: '48%', alignItems: 'center', gap: 6 },
  stamp: { width: STAMP, height: STAMP, borderRadius: STAMP / 2, alignItems: 'center', justifyContent: 'center' },
  stampOn: { backgroundColor: colors.primary, borderWidth: 3, borderColor: colors.primarySoft },
  stampOff: { backgroundColor: colors.surface, borderWidth: 2, borderStyle: 'dashed', borderColor: colors.border },
  badge: { position: 'absolute', right: 6, bottom: 6, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: colors.ink },
  badgeText: { fontSize: 12, fontWeight: '800', color: colors.bg },
  label: { marginTop: 4, fontSize: 16, fontWeight: '800', color: colors.ink },
  labelOff: { color: colors.muted },
  sub: { fontSize: 12, color: colors.faint },
  hint: { fontSize: 13, color: colors.muted, textAlign: 'center', lineHeight: 18 },
}));
