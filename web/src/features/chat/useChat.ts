import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError } from '../../api';

export interface ChatMessage {
  id: string;
  seq: number;
  userId: string;
  displayName: string | null;
  body: string;
  /** Hidden by the moderators: the body is empty and shown as removed. */
  hidden?: boolean;
  createdAt: string;
}

/** A message as shown: saved ones, plus ones still being sent or that failed to send. */
export interface UiMessage extends ChatMessage {
  status?: 'sending' | 'failed';
  localId?: string;
}

export interface ChatOptions {
  /** Only members may read or write; for everyone else the hook does nothing. */
  enabled: boolean;
  /** The Chat tab is open (fast polling, and everything counts as read). */
  active: boolean;
  meId: string | null;
}

interface Pending {
  localId: string;
  body: string;
  status: 'sending' | 'failed';
  createdAt: string;
}

interface ChatResponse {
  open?: boolean;
  closedReason?: 'cancelled' | 'ended' | null;
  messages?: ChatMessage[];
}

const FAST_MS = 4000; // chat tab open
const SLOW_MS = 20_000; // only keeping the unread badge fresh
const PAGE = 50;

const readKey = (sparkId: string) => `spark-chat-read:${sparkId}`;
function storedRead(sparkId: string): number {
  try {
    const n = Number(localStorage.getItem(readKey(sparkId)));
    return Number.isFinite(n) ? n : 0;
  } catch {
    return 0;
  }
}

/** Merges by sequence number, so a message the server repeats (or that we already added after sending) shows once. */
function merge(prev: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  if (incoming.length === 0) return prev;
  const bySeq = new Map(prev.map((m) => [m.seq, m]));
  for (const m of incoming) bySeq.set(m.seq, m);
  return [...bySeq.values()].sort((a, b) => a.seq - b.seq);
}

let counter = 0;
const newLocalId = () => `local-${Date.now()}-${++counter}`;

export function useChat(sparkId: string, { enabled, active, meId }: ChatOptions) {
  const [server, setServer] = useState<ChatMessage[]>([]);
  const [pending, setPending] = useState<Pending[]>([]);
  const [open, setOpen] = useState(true);
  const [closedReason, setClosedReason] = useState<'cancelled' | 'ended' | null>(null);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [lastRead, setLastRead] = useState(() => storedRead(sparkId));
  const cursor = useRef<number | null>(null);
  const inFlight = useRef(false);

  // A different Spark: start clean.
  useEffect(() => {
    setServer([]);
    setPending([]);
    setOpen(true);
    setClosedReason(null);
    setLoading(true);
    setForbidden(false);
    setLastRead(storedRead(sparkId));
    cursor.current = null;
  }, [sparkId]);

  const take = useCallback((messages: ChatMessage[]) => {
    if (messages.length === 0) return;
    setServer((prev) => merge(prev, messages));
    cursor.current = Math.max(cursor.current ?? 0, ...messages.map((m) => m.seq));
  }, []);

  const poll = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      const path =
        cursor.current === null ? `/sparks/${sparkId}/messages?limit=${PAGE}` : `/sparks/${sparkId}/messages?after=${cursor.current}`;
      const r = await api<ChatResponse>(path);
      if (typeof r.open === 'boolean') setOpen(r.open);
      setClosedReason(r.closedReason ?? null);
      take(Array.isArray(r.messages) ? r.messages : []);
      if (cursor.current === null) cursor.current = 0; // loaded, and empty: next polls ask for "after 0"
      setLoading(false);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'not_member') setForbidden(true);
      setLoading(false); // any other error: try again on the next tick
    } finally {
      inFlight.current = false;
    }
  }, [sparkId, take]);

  useEffect(() => {
    if (!enabled || forbidden) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const run = async () => {
      if (cancelled) return;
      // Always do the first load (even in a background tab); after that, skip ticks while the page is hidden.
      if (cursor.current === null || document.visibilityState !== 'hidden') await poll();
      if (cancelled) return;
      timer = setTimeout(run, active ? FAST_MS : SLOW_MS);
    };
    // Coming back to the page: catch up now instead of waiting for the next tick.
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || cancelled) return;
      if (timer) clearTimeout(timer);
      void run();
    };
    document.addEventListener('visibilitychange', onVisible);
    void run();
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      if (timer) clearTimeout(timer);
    };
  }, [enabled, forbidden, active, poll]);

  // While the chat is open everything is read; remember how far, so the badge is right next time.
  useEffect(() => {
    if (!active || server.length === 0) return;
    const last = server[server.length - 1].seq;
    setLastRead(last);
    try {
      localStorage.setItem(readKey(sparkId), String(last));
    } catch {
      /* not remembered */
    }
  }, [active, server, sparkId]);

  const deliver = useCallback(
    async (localId: string, body: string) => {
      try {
        const saved = await api<ChatMessage>(`/sparks/${sparkId}/messages`, { body: { body } });
        take([saved]);
        setPending((p) => p.filter((x) => x.localId !== localId));
      } catch (e) {
        if (e instanceof ApiError && e.code === 'chat_closed') setOpen(false);
        setPending((p) => p.map((x) => (x.localId === localId ? { ...x, status: 'failed' } : x)));
      }
    },
    [sparkId, take],
  );

  const send = useCallback(
    async (text: string) => {
      const body = text.trim();
      if (!body || !enabled) return;
      const localId = newLocalId();
      setPending((p) => [...p, { localId, body, status: 'sending', createdAt: new Date().toISOString() }]);
      await deliver(localId, body);
    },
    [enabled, deliver],
  );

  const retry = useCallback(
    async (localId: string) => {
      const item = pending.find((p) => p.localId === localId);
      if (!item) return;
      setPending((p) => p.map((x) => (x.localId === localId ? { ...x, status: 'sending' } : x)));
      await deliver(localId, item.body);
    },
    [pending, deliver],
  );

  const messages = useMemo<UiMessage[]>(
    () => [
      ...server,
      ...pending.map<UiMessage>((p) => ({
        id: p.localId,
        localId: p.localId,
        seq: Number.MAX_SAFE_INTEGER,
        userId: meId ?? '',
        displayName: 'You',
        body: p.body,
        createdAt: p.createdAt,
        status: p.status,
      })),
    ],
    [server, pending, meId],
  );

  const unread = active ? 0 : server.filter((m) => m.seq > lastRead && m.userId !== meId).length;

  return { messages, open, closedReason, loading, forbidden, unread, send, retry };
}
