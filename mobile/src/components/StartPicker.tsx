import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, radius, space, themedStyles } from '../theme';

/** A Spark can only start in the next 24 hours, and not sooner than this lead time. */
export const WINDOW_MS = 24 * 3_600_000;
export const LEAD_MS = 15 * 60_000;
const MINUTES = [0, 15, 30, 45] as const;
const HOURS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const;
const ITEM_H = 40;
type Period = 'AM' | 'PM';

/** The earliest allowed start: now plus the lead time, rounded up to the next quarter hour. */
export function earliestStart(now: Date): Date {
  const d = new Date(now.getTime() + LEAD_MS);
  d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0);
  return d;
}

export function latestStart(now: Date, windowMs = WINDOW_MS): Date {
  return new Date(now.getTime() + windowMs);
}

export function isAllowed(d: Date, now: Date, windowMs = WINDOW_MS): boolean {
  return d.getTime() >= earliestStart(now).getTime() && d.getTime() <= latestStart(now, windowMs).getTime();
}

const DAY_MS = 86_400_000;
/** Whole calendar days from today to the given date. */
function dayDiff(value: Date, now: Date): number {
  const a = new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const b = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return Math.round((a - b) / DAY_MS);
}
function dayName(offset: number, now: Date): string {
  if (offset === 0) return 'Today';
  if (offset === 1) return 'Tomorrow';
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
  return d.toLocaleDateString([], { weekday: 'short', day: 'numeric' });
}

/** Builds a start time from a day (0 = today, 1 = tomorrow), a 12-hour clock reading and a minute. */
function build(dayOffset: number, hour12: number, period: Period, minute: number, now: Date): Date {
  const h24 = (hour12 % 12) + (period === 'PM' ? 12 : 0);
  const d = new Date(now);
  d.setDate(d.getDate() + dayOffset);
  d.setHours(h24, minute, 0, 0);
  return d;
}

function partsOf(value: Date, now: Date) {
  return {
    dayOffset: dayDiff(value, now),
    hour12: value.getHours() % 12 || 12,
    period: (value.getHours() >= 12 ? 'PM' : 'AM') as Period,
    minute: value.getMinutes(),
  };
}

export function StartPicker({ value, onChange, now = new Date(), windowMs = WINDOW_MS }: { value: Date; onChange: (d: Date) => void; now?: Date; windowMs?: number }) {
  const p = partsOf(value, now);
  const maxDay = Math.floor(windowMs / DAY_MS) + 1;
  const dayOffsets = Array.from({ length: maxDay }, (_, i) => i);
  const ok = (dayOffset: number, hour12: number, period: Period, minute: number) => isAllowed(build(dayOffset, hour12, period, minute, now), now, windowMs);

  const dayEnabled = (dayOffset: number) => HOURS.some((h) => (['AM', 'PM'] as Period[]).some((pr) => MINUTES.some((m) => ok(dayOffset, h, pr, m))));
  const hourEnabled = (h: number) => MINUTES.some((m) => ok(p.dayOffset, h, p.period, m));
  const minuteEnabled = (m: number) => ok(p.dayOffset, p.hour12, p.period, m);
  const periodEnabled = (pr: Period) => HOURS.some((h) => MINUTES.some((m) => ok(p.dayOffset, h, pr, m)));

  // Changing one part keeps the others where possible; if that is outside the window, take the first valid minute.
  function change(next: Partial<{ dayOffset: number; hour12: number; period: Period; minute: number }>) {
    const merged = { ...p, ...next };
    let minute = merged.minute;
    if (!ok(merged.dayOffset, merged.hour12, merged.period, minute)) {
      const firstValid = MINUTES.find((m) => ok(merged.dayOffset, merged.hour12, merged.period, m));
      if (firstValid === undefined) return;
      minute = firstValid;
    }
    const candidate = build(merged.dayOffset, merged.hour12, merged.period, minute, now);
    if (isAllowed(candidate, now, windowMs)) onChange(candidate);
  }

  // Quick choices: the next quarter hour that is at least this many minutes away.
  const quick = [30, 60, 120].map((mins) => {
    const d = new Date(now.getTime() + mins * 60_000);
    d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0);
    return { mins, at: d };
  });
  const isQuickOn = (at: Date) => at.getTime() === value.getTime();

  const dayLabel = dayName(p.dayOffset, now);
  const readout = value.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

  return (
    <View style={styles.wrap}>
      <View style={styles.quickRow}>
        {quick.map((q) => (
          <Pressable
            key={q.mins}
            onPress={() => onChange(q.at)}
            accessibilityRole="button"
            accessibilityState={{ selected: isQuickOn(q.at) }}
            style={[styles.quick, isQuickOn(q.at) && styles.quickOn]}
          >
            <Text style={[styles.quickText, isQuickOn(q.at) && styles.quickTextOn]}>{`In ${q.mins < 60 ? `${q.mins} min` : `${q.mins / 60} hr`}`}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.readout}>{readout}</Text>
      <Text style={styles.readoutSub}>
        {dayLabel}, {readout}
      </Text>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dayRow}>
        {dayOffsets.map((off) => {
          const on = p.dayOffset === off;
          const enabled = dayEnabled(off);
          return (
            <Pressable
              key={off}
              onPress={() => change({ dayOffset: off })}
              disabled={!enabled}
              accessibilityRole="button"
              accessibilityState={{ selected: on, disabled: !enabled }}
              style={[styles.dayPill, on && styles.dayPillOn, !enabled && styles.off]}
            >
              <Text style={[styles.dayText, on && styles.dayTextOn]}>{dayName(off, now)}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={styles.columns}>
        <Column title="Hour" items={HOURS.map(String)} selected={HOURS.indexOf(p.hour12 as (typeof HOURS)[number])} enabled={HOURS.map(hourEnabled)} onPick={(i) => change({ hour12: HOURS[i] })} />
        <Column title="Minute" items={MINUTES.map((m) => String(m).padStart(2, '0'))} selected={MINUTES.indexOf(p.minute as (typeof MINUTES)[number])} enabled={MINUTES.map(minuteEnabled)} onPick={(i) => change({ minute: MINUTES[i] })} />
        <Column title="Period" items={['AM', 'PM']} selected={p.period === 'AM' ? 0 : 1} enabled={(['AM', 'PM'] as Period[]).map(periodEnabled)} onPick={(i) => change({ period: i === 0 ? 'AM' : 'PM' })} />
      </View>
    </View>
  );
}

/** One scrolling wheel. The selected item is highlighted; items outside the window are greyed out and cannot be picked. */
function Column({ title, items, selected, enabled, onPick }: { title: string; items: string[]; selected: number; enabled: boolean[]; onPick: (i: number) => void }) {
  return (
    <View style={styles.column}>
      <Text style={styles.colTitle}>{title}</Text>
      <View style={styles.wheel}>
        <View pointerEvents="none" style={styles.highlight} />
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingVertical: ITEM_H * 2 }} snapToInterval={ITEM_H} decelerationRate="fast">
          {items.map((label, i) => {
            const on = i === selected;
            const can = enabled[i];
            return (
              <Pressable
                key={label}
                onPress={() => can && onPick(i)}
                disabled={!can}
                accessibilityRole="button"
                accessibilityState={{ selected: on, disabled: !can }}
                style={styles.item}
              >
                <Text style={[styles.itemText, on && styles.itemTextOn, !can && styles.itemOff]}>{label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  wrap: { gap: space.md },
  quickRow: { flexDirection: 'row', gap: space.sm },
  quick: { flex: 1, paddingVertical: 10, borderRadius: radius.pill, backgroundColor: colors.bg, alignItems: 'center' },
  quickOn: { backgroundColor: colors.primary },
  quickText: { fontSize: 13, fontWeight: '700', color: colors.inkSoft },
  quickTextOn: { color: colors.onPrimary },
  readout: { fontSize: 40, fontWeight: '800', letterSpacing: -1, color: colors.ink, textAlign: 'center' },
  readoutSub: { fontSize: 14, fontWeight: '700', color: colors.primary, textAlign: 'center', marginTop: -6 },
  dayRow: { flexDirection: 'row', gap: space.sm },
  dayPill: { flex: 1, paddingVertical: 10, borderRadius: radius.pill, backgroundColor: colors.bg, alignItems: 'center' },
  dayPillOn: { backgroundColor: colors.dark },
  dayText: { fontSize: 14, fontWeight: '700', color: colors.inkSoft },
  dayTextOn: { color: colors.onPrimary },
  off: { opacity: 0.35 },
  columns: { flexDirection: 'row', gap: space.sm },
  column: { flex: 1, gap: 6 },
  colTitle: { fontSize: 12, fontWeight: '700', color: colors.muted, textAlign: 'center', letterSpacing: 0.6 },
  wheel: { height: ITEM_H * 5, borderRadius: radius.md, backgroundColor: colors.bg, overflow: 'hidden' },
  highlight: { position: 'absolute', left: 0, right: 0, top: ITEM_H * 2, height: ITEM_H, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border, zIndex: 1 },
  item: { height: ITEM_H, alignItems: 'center', justifyContent: 'center' },
  itemText: { fontSize: 17, fontWeight: '500', color: colors.ink },
  itemTextOn: { fontSize: 22, fontWeight: '800', color: colors.primary },
  itemOff: { color: '#B5BDB9', opacity: 0.5 },
}));
