import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api, ApiError } from '../api';
import { useSession } from '../session';
import { ScreenHeader } from '../components/ScreenHeader';
import type { RootProps } from '../navigation';
import { colors, radius, space } from '../theme';
import type { ChatMessage, SparkDetail } from '../types';

const POLL_MS = 4000;
const GROUP_MS = 5 * 60_000;
const MAX_CHARS = 500;

type Row =
  | { kind: 'day'; key: string; label: string }
  | { kind: 'msg'; key: string; m: ChatMessage; head: boolean };

function dayLabel(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  if (same(d, now)) return 'Today';
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (same(d, y)) return 'Yesterday';
  return d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
}

/** Adds day separators and decides which bubble starts a group (shows the name and time). */
function toRows(messages: ChatMessage[]): Row[] {
  const rows: Row[] = [];
  let prev: ChatMessage | undefined;
  for (const m of messages) {
    const newDay = !prev || new Date(prev.createdAt).toDateString() !== new Date(m.createdAt).toDateString();
    if (newDay) rows.push({ kind: 'day', key: `day-${m.id}`, label: dayLabel(m.createdAt) });
    const head = newDay || !prev || prev.userId !== m.userId || new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() > GROUP_MS;
    rows.push({ kind: 'msg', key: m.id, m, head });
    prev = m;
  }
  return rows;
}

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/** The Spark's group chat, named after the Spark. Messages refresh every few seconds. */
export function ChatScreen({ route, navigation }: RootProps<'Chat'>) {
  const { id } = route.params;
  const { me } = useSession();
  const [spark, setSpark] = useState<SparkDetail | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [closed, setClosed] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [newBelow, setNewBelow] = useState(false);
  const list = useRef<FlatList<Row>>(null);
  const atEnd = useRef(true);
  const seen = useRef(0);

  const canModerate = spark?.myRole === 'host' || spark?.myRole === 'admin';

  useEffect(() => {
    let alive = true;
    api<SparkDetail>(`/sparks/${id}`)
      .then((d) => alive && setSpark(d))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [id]);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      try {
        const res = await api<{ open: boolean; closedReason: string | null; messages: ChatMessage[] }>(`/sparks/${id}/messages?limit=100`);
        if (!alive) return;
        setMessages(res.messages);
        setClosed(res.open ? null : res.closedReason === 'cancelled' ? 'This Spark was cancelled' : 'Chat closed');
        setError('');
      } catch (e) {
        if (alive) setError(e instanceof ApiError && e.code === 'network_error' ? 'Waiting for network' : e instanceof ApiError ? e.message : 'Could not load messages');
      } finally {
        if (alive) {
          setLoading(false);
          timer = setTimeout(tick, POLL_MS);
        }
      }
    };
    void tick();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [id]);

  // Stay at the newest message, unless the reader scrolled up: then offer a way back.
  useEffect(() => {
    if (messages.length > seen.current) {
      const last = messages[messages.length - 1];
      if (seen.current === 0 || atEnd.current || last?.userId === me?.userId) {
        list.current?.scrollToEnd({ animated: seen.current !== 0 });
        setNewBelow(false);
      } else {
        setNewBelow(true);
      }
    }
    seen.current = messages.length;
  }, [messages, me?.userId]);

  async function send() {
    const body = text.trim();
    if (!body) return;
    setText('');
    try {
      const saved = await api<ChatMessage>(`/sparks/${id}/messages`, { method: 'POST', body: { body } });
      setMessages((prev) => (prev.some((m) => m.id === saved.id) ? prev : [...prev, saved]));
    } catch (e) {
      setText(body);
      setError(e instanceof ApiError ? e.message : 'Message not sent');
    }
  }

  /** Long press on a message: report it, and let the host or an admin remove it. */
  function onLongPress(m: ChatMessage) {
    if (m.hidden || m.userId === me?.userId) return;
    const buttons: { text: string; style?: 'cancel' | 'destructive'; onPress?: () => void }[] = [
      {
        text: 'Report',
        onPress: () =>
          void api('/reports', { method: 'POST', body: { targetType: 'message', targetId: m.id, reasonCode: 'other', reason: 'Reported from chat' } })
            .then(() => Alert.alert('Thanks', 'We will review this.'))
            .catch(() => Alert.alert('Could not report', 'Try again in a moment.')),
      },
    ];
    if (canModerate) {
      buttons.push({
        text: 'Remove message',
        style: 'destructive',
        onPress: () => void api(`/sparks/${id}/messages/${m.id}/hide`, { method: 'POST' }).then(() => setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, hidden: true, body: '' } : x)))),
      });
    }
    buttons.push({ text: 'Cancel', style: 'cancel' });
    Alert.alert('Message', undefined, buttons);
  }

  const rows = toRows(messages);
  const count = spark?.joinedCount ?? 0;

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
      <ScreenHeader
        title={spark?.title ?? 'Chat'}
        right={
          <Pressable onPress={() => navigation.navigate('ChatInfo', { id })} accessibilityRole="button" accessibilityLabel="Chat info" hitSlop={10}>
            <Ionicons name="information-circle-outline" size={24} color={colors.ink} />
          </Pressable>
        }
      />
      <View style={styles.subhead}>
        <Text style={styles.subText}>
          {count} {count === 1 ? 'member' : 'members'}
          {spark ? ` · ${new Date(spark.startsAt).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}` : ''}
        </Text>
      </View>

      {loading && rows.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : (
        <FlatList
          ref={list}
          data={rows}
          keyExtractor={(r) => r.key}
          contentContainerStyle={styles.list}
          onScroll={(e) => {
            const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
            atEnd.current = contentSize.height - contentOffset.y - layoutMeasurement.height < 120;
            if (atEnd.current) setNewBelow(false);
          }}
          scrollEventThrottle={100}
          ListEmptyComponent={<Text style={styles.empty}>No messages yet. Say hello and agree on a meeting point.</Text>}
          renderItem={({ item }) => {
            if (item.kind === 'day') {
              return (
                <View style={styles.dayRow}>
                  <Text style={styles.dayText}>{item.label}</Text>
                </View>
              );
            }
            const { m, head } = item;
            const mine = m.userId === me?.userId;
            return (
              <Pressable onLongPress={() => onLongPress(m)} delayLongPress={350} style={[styles.row, mine ? styles.rowMine : styles.rowOther, head && styles.rowHead]}>
                {!mine && head && <Text style={styles.name}>{m.displayName ?? 'Someone'} · {timeOf(m.createdAt)}</Text>}
                <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleOther, m.hidden && styles.bubbleHidden]}>
                  <Text style={[styles.bubbleText, mine && styles.bubbleTextMine, m.hidden && styles.hiddenText]}>{m.hidden ? 'Message removed' : m.body}</Text>
                </View>
                {mine && head && <Text style={styles.mineTime}>{timeOf(m.createdAt)}</Text>}
              </Pressable>
            );
          }}
        />
      )}

      {newBelow && (
        <Pressable onPress={() => list.current?.scrollToEnd({ animated: true })} style={styles.newPill} accessibilityRole="button">
          <Text style={styles.newText}>New messages ↓</Text>
        </Pressable>
      )}

      {error !== '' && (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      )}

      {closed ? (
        <View style={styles.closed}>
          <Text style={styles.closedText}>{closed}</Text>
        </View>
      ) : (
        <View style={styles.composer}>
          <View style={styles.inputWrap}>
            <TextInput
              style={styles.input}
              value={text}
              onChangeText={(t) => setText(t.slice(0, MAX_CHARS))}
              placeholder="Message"
              placeholderTextColor={colors.faint}
              multiline
              accessibilityLabel="Message"
            />
            {text.length >= 400 && <Text style={styles.counter}>{MAX_CHARS - text.length} left</Text>}
          </View>
          <Pressable
            onPress={send}
            disabled={!text.trim()}
            accessibilityRole="button"
            accessibilityLabel="Send message"
            style={({ pressed }) => [styles.send, !text.trim() && styles.sendOff, pressed && styles.pressed]}
          >
            <Ionicons name="arrow-up" size={20} color={colors.onPrimary} />
          </Pressable>
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  subhead: { paddingHorizontal: space.lg, paddingVertical: space.sm, backgroundColor: colors.surface, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  subText: { fontSize: 13, color: colors.muted, fontWeight: '600', textAlign: 'center' },
  list: { padding: space.lg, paddingBottom: space.xl, gap: 2 },
  empty: { textAlign: 'center', color: colors.muted, marginTop: 40, paddingHorizontal: space.xl, lineHeight: 22 },
  dayRow: { alignSelf: 'center', marginVertical: space.md, backgroundColor: colors.surface, paddingHorizontal: 12, paddingVertical: 5, borderRadius: radius.pill },
  dayText: { fontSize: 12, fontWeight: '700', color: colors.muted },
  row: { maxWidth: '80%', marginTop: 2 },
  rowHead: { marginTop: space.sm },
  rowMine: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  rowOther: { alignSelf: 'flex-start', alignItems: 'flex-start' },
  name: { fontSize: 12, fontWeight: '700', color: colors.primary, marginLeft: 14, marginBottom: 2 },
  bubble: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 18 },
  bubbleMine: { backgroundColor: colors.primary, borderBottomRightRadius: 6 },
  bubbleOther: { backgroundColor: colors.surface, borderBottomLeftRadius: 6 },
  bubbleHidden: { backgroundColor: colors.chip },
  bubbleText: { fontSize: 16, lineHeight: 22, color: colors.ink },
  bubbleTextMine: { color: colors.onPrimary },
  hiddenText: { fontStyle: 'italic', color: colors.muted },
  mineTime: { fontSize: 11, color: colors.faint, marginTop: 2, marginRight: 4 },
  newPill: { alignSelf: 'center', position: 'absolute', bottom: 92, backgroundColor: colors.surface, paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.pill, shadowColor: colors.dark, shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } },
  newText: { fontSize: 13, fontWeight: '700', color: colors.primary },
  error: { color: colors.danger, fontSize: 13, paddingHorizontal: space.lg, paddingBottom: space.xs },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm, padding: space.md, paddingBottom: 30, backgroundColor: colors.surface, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  inputWrap: { flex: 1 },
  input: { maxHeight: 120, minHeight: 44, backgroundColor: colors.bg, borderRadius: 22, paddingHorizontal: space.lg, paddingTop: 11, paddingBottom: 11, fontSize: 16, color: colors.ink },
  counter: { alignSelf: 'flex-end', fontSize: 11, color: colors.muted, marginTop: 2, marginRight: 6 },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  sendOff: { opacity: 0.4 },
  pressed: { transform: [{ scale: 0.95 }] },
  closed: { padding: space.lg, paddingBottom: 34, backgroundColor: colors.surface, alignItems: 'center' },
  closedText: { color: colors.muted, fontSize: 15, fontWeight: '600' },
});
