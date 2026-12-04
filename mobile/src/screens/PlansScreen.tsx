import { useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api, ApiError } from '../api';
import { usePlan, type PlanLimits } from '../plan';
import { ScreenHeader } from '../components/ScreenHeader';
import { colors, radius, space, themedStyles } from '../theme';

/** One row of the comparison: a label, and what each plan gets. */
interface Row {
  label: string;
  free: string;
  pro: string;
}

function rowsFor(free: PlanLimits, pro: PlanLimits): Row[] {
  const days = (ms: number) => `${Math.round(ms / 86_400_000)} ${Math.round(ms / 86_400_000) === 1 ? 'day' : 'days'} ahead`;
  return [
    { label: 'People per Spark', free: `Up to ${free.capacity}`, pro: `Up to ${pro.capacity}` },
    { label: 'Sparks you can create in 24 hours', free: `${free.createdPerDay}`, pro: `Up to ${pro.createdPerDay}` },
    { label: 'How far ahead you can plan', free: days(free.leadMs), pro: days(pro.leadMs) },
    { label: 'Repeating Sparks', free: free.repeatingSeries ? `${free.repeatingSeries}` : 'Not included', pro: `Up to ${pro.repeatingSeries}` },
    { label: 'Feature a Spark', free: free.featuredPerMonth ? `${free.featuredPerMonth} a month` : 'Not included', pro: `${pro.featuredPerMonth} a month` },
    { label: 'Host insights', free: free.insights ? 'Included' : 'Not included', pro: pro.insights ? 'Included' : 'Not included' },
    { label: 'Show interest each day', free: `${free.interestsPerDay}`, pro: `${pro.interestsPerDay}` },
    { label: 'Browse other cities', free: 'Within 30 km', pro: 'Anywhere' },
    { label: 'Travel mode', free: 'Not included', pro: 'Included' },
    { label: 'Cover pictures', free: 'Not included', pro: 'Included' },
  ];
}

/** Free and Host Pro, side by side. Pro is chosen here, with the price shown up front. */
export function PlansScreen() {
  const { info, refresh } = usePlan();
  const [busy, setBusy] = useState(false);

  if (!info) {
    return (
      <View style={styles.screen}>
        <ScreenHeader title="Plans" />
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      </View>
    );
  }

  const isPro = info.plan === 'pro';
  const price = info.priceRupees ?? 299;
  const days = info.periodDays ?? 30;
  const rows = rowsFor(info.freeLimits, info.proLimits);

  async function choosePro() {
    setBusy(true);
    try {
      const { payUrl } = await api<{ payUrl: string }>('/me/plan/checkout', { method: 'POST' });
      await Linking.openURL(payUrl);
    } catch (e) {
      Alert.alert('Could not start payment', e instanceof ApiError ? e.message : 'Try again in a moment.');
    } finally {
      setBusy(false);
    }
  }

  async function startTrial() {
    setBusy(true);
    try {
      await api('/me/plan/trial', { method: 'POST' });
      await refresh();
      Alert.alert('Host Pro is on', 'Your 14-day free trial has started.');
    } catch (e) {
      Alert.alert('Could not start the trial', e instanceof ApiError ? e.message : 'Try again in a moment.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Plans" />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.lead}>Start free. Upgrade when you want to host bigger, plan further ahead, and go further afield.</Text>

        <View style={styles.table}>
          <View style={styles.headRow}>
            <View style={styles.labelCell} />
            <View style={styles.planCell}>
              <Text style={styles.planName}>Free</Text>
              <Text style={styles.planPrice}>₹0</Text>
            </View>
            <View style={[styles.planCell, styles.proCol]}>
              <Text style={[styles.planName, styles.proText]}>Host Pro</Text>
              <Text style={[styles.planPrice, styles.proText]}>₹{price}</Text>
              <Text style={[styles.planSub, styles.proText]}>per {days} days</Text>
            </View>
          </View>
          {rows.map((r, i) => (
            <View key={r.label} style={[styles.row, i % 2 === 0 && styles.rowAlt]}>
              <View style={styles.labelCell}>
                <Text style={styles.label}>{r.label}</Text>
              </View>
              <View style={styles.planCell}>
                <Text style={styles.value}>{r.free}</Text>
              </View>
              <View style={[styles.planCell, styles.proCol]}>
                <Text style={[styles.value, styles.proValue]}>{r.pro}</Text>
              </View>
            </View>
          ))}
        </View>

        <Text style={styles.note}>Browsing and joining Sparks is free on both plans. Host Pro is for people who host.</Text>

        {isPro ? (
          <View style={styles.current}>
            <Text style={styles.currentText}>You are on Host Pro</Text>
          </View>
        ) : (
          <View style={styles.actions}>
            {info.paymentsReady ? (
              <Pressable onPress={() => void choosePro()} disabled={busy} accessibilityRole="button" style={[styles.primary, busy && styles.disabled]}>
                {busy ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.primaryText}>Choose Host Pro · ₹{price}</Text>}
              </Pressable>
            ) : (
              <View style={[styles.primary, styles.soon]}>
                <Text style={styles.soonText}>Host Pro payments are coming soon</Text>
              </View>
            )}
            {info.trialAvailable && (
              <Pressable onPress={() => void startTrial()} disabled={busy} accessibilityRole="button" style={styles.secondary}>
                <Text style={styles.secondaryText}>Start a 14-day free trial</Text>
              </Pressable>
            )}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { padding: space.lg, gap: space.lg, paddingBottom: space.xl },
  lead: { fontSize: 15, color: colors.muted, lineHeight: 21 },
  table: { backgroundColor: colors.surface, borderRadius: radius.lg, overflow: 'hidden' },
  headRow: { flexDirection: 'row', alignItems: 'stretch', paddingTop: space.md, paddingBottom: space.sm },
  row: { flexDirection: 'row', alignItems: 'stretch', minHeight: 52 },
  rowAlt: { backgroundColor: colors.bg },
  labelCell: { flex: 1.6, justifyContent: 'center', paddingLeft: space.md, paddingRight: space.xs, paddingVertical: space.sm },
  label: { fontSize: 13, fontWeight: '600', color: colors.ink, lineHeight: 17 },
  planCell: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, paddingVertical: space.sm },
  planName: { fontSize: 14, fontWeight: '800', color: colors.ink },
  planPrice: { fontSize: 18, fontWeight: '800', color: colors.ink },
  planSub: { fontSize: 11, color: colors.muted },
  value: { fontSize: 13, color: colors.ink, textAlign: 'center' },
  proCol: { backgroundColor: colors.primarySoft },
  proText: { color: colors.primary },
  proValue: { fontWeight: '800', color: colors.primary },
  note: { fontSize: 13, color: colors.muted, lineHeight: 18 },
  actions: { gap: space.sm },
  primary: { height: 56, borderRadius: radius.lg, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontSize: 16, fontWeight: '800', color: colors.onPrimary },
  soon: { backgroundColor: colors.chip },
  soonText: { fontSize: 15, fontWeight: '700', color: colors.muted },
  secondary: { height: 50, borderRadius: radius.lg, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { fontSize: 15, fontWeight: '700', color: colors.ink },
  current: { height: 56, borderRadius: radius.lg, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  currentText: { fontSize: 16, fontWeight: '800', color: colors.primary },
  disabled: { opacity: 0.5 },
}));
