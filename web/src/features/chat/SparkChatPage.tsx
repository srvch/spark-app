import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../../api';
import { useAuth } from '../../auth';
import { ReportDialog, type ReportTarget } from '../trust/ReportDialog';
import { ChatPanel } from './ChatPanel';
import type { UiMessage } from './useChat';
import { useChat } from './useChat';
import './sparkChat.css';

interface SparkSummary {
  id: string;
  title: string;
  myStatus: string | null;
}

export interface ChatMember {
  userId: string;
  displayName: string | null;
  isHost: boolean;
  verified: boolean;
  isMe: boolean;
}

const MEMBERS_MS = 30_000;

/** Everyone in the chat, behind one line: "3 in this Spark", opened to a list. */
function Members({ members }: { members: ChatMember[] }) {
  const [open, setOpen] = useState(false);
  if (members.length === 0) return null;
  return (
    <div className="sp-chatmembers">
      <button type="button" className="sp-chatmembers__toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {members.length} in this Spark
      </button>
      {open && (
        <ul className="sp-chatmembers__list" aria-label="People in this Spark">
          {members.map((m) => (
            <li key={m.userId} className="sp-chatmembers__item">
              <span className="sp-chatmembers__name">{m.isMe ? 'You' : m.displayName ?? 'Someone'}</span>
              {m.isHost && <span className="sp-chatmembers__tag">Host</span>}
              {m.verified && <span className="sp-chatmembers__tag">Verified</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The group chat for one Spark, on its own screen (not inside the Spark page). */
export function SparkChatPage() {
  const { id = '' } = useParams();
  const { user } = useAuth();
  const [spark, setSpark] = useState<SparkSummary | null>(null);
  const [members, setMembers] = useState<ChatMember[]>([]);
  const [error, setError] = useState('');
  const [reporting, setReporting] = useState<ReportTarget | null>(null);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let current = true;
    api<SparkSummary>(`/sparks/${id}`)
      .then((d) => current && setSpark(d))
      .catch(() => current && setError('Could not open this chat.'));
    return () => {
      current = false;
    };
  }, [id]);

  const member = spark?.myStatus === 'host' || spark?.myStatus === 'joined';

  // The member list refreshes now and then, so people who join or leave show up without a reload.
  useEffect(() => {
    if (!member) return;
    let current = true;
    let timer: ReturnType<typeof setInterval> | undefined;
    const load = () =>
      api<{ members: ChatMember[] }>(`/sparks/${id}/chat/members`)
        .then((d) => current && setMembers(Array.isArray(d.members) ? d.members : []))
        .catch(() => undefined); // keep the last list; try again on the next tick
    void load();
    timer = setInterval(load, MEMBERS_MS);
    return () => {
      current = false;
      if (timer) clearInterval(timer);
    };
  }, [id, member]);

  const chat = useChat(id, { enabled: !!spark && member, active: true, meId: user?.userId ?? null });

  if (error) return <p className="sp-banner sp-banner--danger" role="alert">{error}</p>;
  if (!spark) return <p className="sp-state">Loading chat…</p>;
  if (!member) return <p className="sp-state">Only people in this Spark can open its chat.</p>;

  const report = (m: UiMessage) =>
    setReporting({ targetType: 'message', targetId: m.id, what: `a message from ${m.displayName ?? 'someone'}` });

  return (
    <section className="sp-chatpage" aria-label={`Chat for ${spark.title}`}>
      <h1 className="sp-chatpage__title">{spark.title}</h1>
      <Members members={members} />
      {notice && (
        <p className="sp-chatpage__notice" role="status">
          {notice}
        </p>
      )}
      <ChatPanel chat={chat} meId={user?.userId ?? ''} onReport={report} />
      <ReportDialog target={reporting} onClose={() => setReporting(null)} onSent={() => setNotice('Thanks, we will review this.')} />
    </section>
  );
}
