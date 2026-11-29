import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Button, Icon, Skeleton } from '../../design';
import type { useChat, UiMessage } from './useChat';
import './chat.css';

export type ChatView = ReturnType<typeof useChat>;

const GROUP_GAP_MS = 5 * 60_000;
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

function dayLabel(iso: string, now = new Date()): string {
  const d = new Date(iso);
  if (dayKey(d) === dayKey(now)) return 'Today';
  if (dayKey(d) === dayKey(new Date(now.getTime() - 86_400_000))) return 'Yesterday';
  return d
    .toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) })
    .replace(',', '');
}

type Row = { kind: 'day'; key: string; label: string } | { kind: 'msg'; key: string; m: UiMessage; head: boolean };

function toRows(messages: UiMessage[]): Row[] {
  const rows: Row[] = [];
  let prev: UiMessage | undefined;
  for (const m of messages) {
    const newDay = !prev || dayKey(new Date(prev.createdAt)) !== dayKey(new Date(m.createdAt));
    if (newDay) rows.push({ kind: 'day', key: `day-${m.id}`, label: dayLabel(m.createdAt) });
    const head = newDay || !prev || prev.userId !== m.userId || new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() > GROUP_GAP_MS;
    rows.push({ kind: 'msg', key: m.id, m, head });
    prev = m;
  }
  return rows;
}

export function ChatPanel({ chat, meId, onReport }: { chat: ChatView; meId: string; onReport?: (m: UiMessage) => void }) {
  const { messages, open, closedReason, loading, send, retry } = chat;
  const [text, setText] = useState('');
  const [newBelow, setNewBelow] = useState(false);
  const end = useRef<HTMLLIElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const seen = useRef(0);

  const scroller = () => end.current?.closest('.sp-sheet__body, .sp-panel__scroll') as HTMLElement | null;
  const nearBottom = (el: HTMLElement | null) => !el || el.scrollHeight - el.scrollTop - el.clientHeight < 160;
  const toEnd = () => end.current?.scrollIntoView?.({ block: 'end' });

  // Stay at the newest message, unless you scrolled up to read: then offer a way back.
  useEffect(() => {
    const last = messages[messages.length - 1];
    const firstLoad = seen.current === 0 && messages.length > 0;
    if (messages.length > seen.current) {
      if (firstLoad || last?.userId === meId || nearBottom(scroller())) toEnd();
      else setNewBelow(true);
    }
    seen.current = messages.length;
  }, [messages, meId]);

  useEffect(() => {
    const el = scroller();
    if (!el) return;
    const onScroll = () => nearBottom(el) && setNewBelow(false);
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [messages.length === 0]);

  function submit(e?: FormEvent) {
    e?.preventDefault();
    if (!text.trim()) return;
    void send(text);
    setText('');
    if (box.current) box.current.style.height = 'auto';
  }
  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  }

  const rows = toRows(messages);
  return (
    <section className="sp-chat">
      <p className="sp-chat__note">
        <Icon name="lock" size={14} />
        <span>Only people in this Spark can see this chat. Please don't share phone numbers.</span>
      </p>

      <div className="sp-chat__log" role="log" aria-label="Chat messages" aria-live="polite" aria-busy={loading}>
        {loading && messages.length === 0 ? (
          <div className="sp-chat__skeleton">
            <Skeleton width="60%" height={40} radius={16} />
            <Skeleton width="45%" height={40} radius={16} />
          </div>
        ) : messages.length === 0 ? (
          <p className="sp-muted sp-chat__empty">No messages yet. Say hello and agree on a meeting point.</p>
        ) : null}
        <ul className="sp-chat__list">
          {rows.map((r) =>
            r.kind === 'day' ? (
              <li key={r.key} className="sp-chat__day">
                <span>{r.label}</span>
              </li>
            ) : (
              <li
                key={r.key}
                className={`sp-chat__msg ${r.m.userId === meId ? 'sp-chat__msg--mine' : 'sp-chat__msg--other'}${r.m.status === 'sending' ? ' is-sending' : ''}${r.m.status === 'failed' ? ' is-failed' : ''}${r.head ? ' is-head' : ''}`}
              >
                {r.head && (
                  <span className="sp-chat__meta">{r.m.userId === meId ? timeOf(r.m.createdAt) : `${r.m.displayName ?? 'Someone'} · ${timeOf(r.m.createdAt)}`}</span>
                )}
                <span className="sp-chat__bubble">{r.m.body}</span>
                {r.m.status === 'failed' && (
                  <button type="button" className="sp-chat__retry" onClick={() => r.m.localId && void retry(r.m.localId)}>
                    Not sent · Retry
                  </button>
                )}
                {onReport && r.m.userId !== meId && !r.m.status && !r.m.hidden && (
                  <button type="button" className="sp-chat__report" onClick={() => onReport(r.m)}>
                    Report
                  </button>
                )}
              </li>
            ),
          )}
          <li ref={end} className="sp-chat__end" aria-hidden="true" />
        </ul>
      </div>

      {newBelow && (
        <button type="button" className="sp-chat__new" onClick={() => (toEnd(), setNewBelow(false))}>
          New messages
          <Icon name="chevron-down" size={14} />
        </button>
      )}

      {open ? (
        <form className="sp-chat__composer" onSubmit={submit}>
          <textarea
            ref={box}
            className="sp-chat__input"
            aria-label="Message"
            placeholder="Message…"
            rows={1}
            maxLength={500}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              e.target.style.height = 'auto';
              e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
            }}
            onKeyDown={onKeyDown}
          />
          <Button type="submit" aria-label="Send message" disabled={!text.trim()} className="sp-chat__send">
            <Icon name="send" size={20} strokeWidth={2.2} />
          </Button>
        </form>
      ) : (
        <p className="sp-chat__closed" role="status">
          {closedReason === 'cancelled' ? 'This Spark was cancelled' : 'Chat has closed'}
        </p>
      )}
    </section>
  );
}
