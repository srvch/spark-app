import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../../api';
import { useAuth } from '../../auth';
import { Badge, Button, CapacityBar, Chip, Icon, LinkButton, Skeleton, buttonClass } from '../../design';
import { formatStart, isHostPanelOpen, startLabel } from '../../format';
import { CATEGORY_IMAGE, categoryMeta } from '../../lib/categories';
import { downloadIcs } from '../../lib/calendar';
import { isCheckInOpen, SKILL_LABELS } from '../../lib/checkIn';
import { ShareDialog } from '../share/ShareDialog';
import { whenText } from '../../lib/share';
import { ReportDialog, type ReportTarget } from '../trust/ReportDialog';
import { useChat } from '../chat/useChat';
import { HostPanel, type HostMember } from './HostPanel';
import { JoinBar } from './JoinBar';
import { VenueCard } from './VenueCard';
import './detail.css';

interface Detail {
  id: string;
  title: string;
  recurring: boolean;
  seriesActive: boolean;
  skill: 'any' | 'beginner' | 'intermediate';
  audience: 'everyone' | 'verified';
  myCheckedIn?: boolean;
  waitlistCount?: number;
  checkedInCount?: number;
  description: string;
  category: string;
  areaLabel: string;
  startsAt: string;
  endsAt: string;
  capacity: number;
  joinMode: 'instant' | 'approval';
  joinedCount: number;
  hostId: string;
  hostName: string | null;
  status: string;
  myStatus: string | null;
  venueText?: string;
  exactLat?: number;
  exactLng?: number;
  members?: HostMember[];
}

export function SparkDetail() {
  const { id } = useParams();
  const [s, setS] = useState<Detail | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const sharing = params.get('share') === '1';
  const setSharing = (open: boolean) =>
    setParams(
      (p) => {
        const q = new URLSearchParams(p);
        if (open) q.set('share', '1');
        else q.delete('share');
        return q;
      },
      { replace: true },
    );
  const isMember = s?.myStatus === 'host' || s?.myStatus === 'joined';
  // The chat has its own screen now; here we only need the unread count for the "Open chat" button.
  const chat = useChat(id ?? '', { enabled: !!id && isMember, active: false, meId: user?.userId ?? null });
  const navigate = useNavigate();
  // Older notifications link to /sparks/:id?tab=chat; send them to the chat screen.
  const legacyChat = params.get('tab') === 'chat';
  useEffect(() => {
    if (legacyChat && id) navigate(`/sparks/${id}/chat`, { replace: true });
  }, [legacyChat, id, navigate]);

  const load = useCallback(
    async (isCurrent: () => boolean = () => true) => {
      try {
        const d = await api<Detail>(`/sparks/${id}`);
        if (!isCurrent()) return;
        setS(d);
        setError('');
      } catch (e) {
        if (!isCurrent()) return;
        setError(e instanceof ApiError ? e.message : 'Could not load this Spark');
      }
    },
    [id],
  );

  useEffect(() => {
    let cancelled = false;
    setS(null);
    setError('');
    setNotice('');
    setBlocked(false);
    void load(() => !cancelled);
    return () => {
      cancelled = true;
    };
  }, [load]);

  /** Runs one write action. No-op while another is in flight; resolves true on success. */
  async function act(path: string, method = 'POST', body?: unknown): Promise<boolean> {
    if (busy) return false;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const payload = body !== undefined ? body : method === 'DELETE' ? undefined : {};
      await api(`/sparks/${id}${path}`, { method, body: payload });
      await load();
      return true;
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function blockHost(hostId: string) {
    if (busy || !window.confirm('Block this host? You will no longer see their Sparks.')) return;
    setBusy(true);
    setError('');
    try {
      await api('/blocks', { body: { userId: hostId } });
      setBlocked(true);
      setNotice('Host blocked.');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not block this host');
    } finally {
      setBusy(false);
    }
  }

  const [reporting, setReporting] = useState<ReportTarget | null>(null);

  if (error && !s) {
    return (
      <div className="sp-detail">
        <LinkButton to="/" variant="ghost" size="sm" className="sp-detail__back">
          <Icon name="chevron-left" size={16} />
          Back
        </LinkButton>
        <p className="sp-state sp-state--error" role="alert">
          {error}
        </p>
      </div>
    );
  }
  if (!s) {
    return (
      <div className="sp-detail" aria-busy="true">
        <p className="sp-sr-only" role="status">
          Loading…
        </p>
        <Skeleton width={90} height={32} radius={16} />
        <Skeleton width="70%" height={28} />
        <Skeleton width="50%" height={16} />
        <Skeleton height={64} radius={12} />
      </div>
    );
  }

  const meta = categoryMeta(s.category);
  const when = startLabel(s.startsAt, s.endsAt);
  const isHost = s.myStatus === 'host';
  const panelOpen = isHostPanelOpen(s);
  const full = s.joinedCount >= s.capacity;

  return (
    <article className="sp-detail" style={{ '--cat': `var(${meta.cssVar})` } as CSSProperties}>
      <div className="sp-detail__hero" aria-hidden="true">
        <img src={CATEGORY_IMAGE[s.category as keyof typeof CATEGORY_IMAGE]} alt="" width={84} height={84} />
      </div>
      <header className="sp-detail__head">
        <div className="sp-detail__top">
          <LinkButton to="/" variant="ghost" size="sm" className="sp-detail__back">
            <Icon name="chevron-left" size={16} />
            Back
          </LinkButton>
          <div className="sp-detail__actions">
            {isMember && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  downloadIcs({
                    id: s.id,
                    title: s.title,
                    start: new Date(s.startsAt),
                    end: new Date(s.endsAt),
                    location: s.venueText || s.areaLabel,
                    description: `${window.location.origin}/sparks/${s.id}`,
                  }, `${s.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'spark'}.ics`)
                }
              >
                <Icon name="calendar" size={16} />
                Add to calendar
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={() => setSharing(true)}>
              <Icon name="share" size={16} />
              Share
            </Button>
          </div>
        </div>
        <div className="sp-detail__chips">
          <Chip category={s.category} icon={meta.icon}>
            {meta.label}
          </Chip>
          {s.status === 'active' && when.tone !== 'muted' && <Badge tone={when.tone === 'live' ? 'ok' : 'soon'}>{when.text}</Badge>}
          {s.recurring && <Badge tone="info">{s.seriesActive ? 'Weekly' : 'Weekly · ended'}</Badge>}
          {s.skill !== 'any' && <Badge tone="muted">{SKILL_LABELS[s.skill]}</Badge>}
          {s.audience === 'verified' && <Badge tone="info" icon="check">Verified members only</Badge>}
          {isHost && s.checkedInCount !== undefined && <Badge tone="ok">{s.checkedInCount} checked in</Badge>}
          {isHost && (s.waitlistCount ?? 0) > 0 && <Badge tone="soon">{s.waitlistCount} waiting</Badge>}
        </div>
        <h1 className="sp-detail__title sp-title">{s.title}</h1>
        <ul className="sp-detail__facts">
          <li>
            <Icon name="clock" size={16} />
            <span>{formatStart(s.startsAt)}</span>
          </li>
          <li>
            <Icon name="map-pin" size={16} />
            <span>{s.areaLabel}</span>
          </li>
          <li>
            <Icon name="user" size={16} />
            <span>hosted by <Link to={`/people/${s.hostId}`}>{s.hostName ?? 'a neighbour'}</Link></span>
          </li>
        </ul>
      </header>

      {isMember && (
        <LinkButton to={`/sparks/${s.id}/chat`} variant="secondary" className="sp-detail__chatlink">
          <Icon name="send" size={16} />
          Open chat
          {chat.unread > 0 && <Badge tone="soon">{chat.unread} new</Badge>}
        </LinkButton>
      )}

      {s.status === 'cancelled' && (
        <p className="sp-banner sp-banner--danger" role="status">
          This Spark was cancelled.
        </p>
      )}
      {s.description && <p className="sp-detail__desc">{s.description}</p>}

      <div className="sp-detail__capacity">
        <CapacityBar joined={s.joinedCount} capacity={s.capacity} />
        {full && <Badge tone="muted">Full</Badge>}
      </div>

      <VenueCard venueText={s.venueText} />

      {isMember && s.status !== 'cancelled' && (
        <a className={buttonClass('secondary', 'sm', 'sp-detail__cal')} href={`/api/sparks/${s.id}/calendar.ics`} download>
          <Icon name="calendar" size={16} />
          Add to calendar
        </a>
      )}

      {error && (
        <p className="sp-banner sp-banner--danger" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="sp-banner" role="status">
          {notice}
        </p>
      )}

      {!isHost && (
        <div className="sp-detail__footer">
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => setReporting({ targetType: 'spark', targetId: s.id, what: 'this Spark' })}>
            Report
          </Button>
          {!blocked && (
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => void blockHost(s.hostId)}>
              Block host
            </Button>
          )}
        </div>
      )}

      {isMember && s.status === 'active' && isCheckInOpen(s) && (
        <div className="sp-checkin">
          {s.myCheckedIn ? (
            <Badge tone="ok" icon="check">You are checked in</Badge>
          ) : (
            <Button size="lg" disabled={busy} onClick={() => void act('/checkin')}>
              I&apos;m here
            </Button>
          )}
        </div>
      )}

      {panelOpen && !isHost && (
        <JoinBar spark={s} busy={busy} onJoin={() => void act('/join')} onLeave={() => void act('/leave')} />
      )}

      {isHost && s.recurring && s.seriesActive && s.status === 'active' && (
        <div className="sp-detail__footer">
          <Button variant="secondary" size="sm" disabled={busy} onClick={() => void act('/end-series')}>
            Stop repeating
          </Button>
        </div>
      )}

      {isHost && panelOpen && (
        <HostPanel
          key={s.id}
          hostId={s.hostId}
          venueText={s.venueText}
          members={s.members ?? []}
          busy={busy}
          onSaveVenue={(venue) => act('', 'PATCH', { venueText: venue })}
          onCancelSpark={() => void act('/cancel')}
          onAccept={(uid) => void act(`/requests/${uid}/accept`)}
          onDecline={(uid) => void act(`/requests/${uid}/decline`)}
          ended={new Date(s.endsAt).getTime() <= Date.now()}
          onRemove={(uid) => void act(`/members/${uid}`, 'DELETE')}
          onNoShow={(uid) => void act(`/members/${uid}/no-show`)}
        />
      )}
      <ShareDialog open={sharing} onOpenChange={setSharing} spark={{ id: s.id, title: s.title }} justCreated={s.myStatus === 'host'} details={{ when: whenText(s.startsAt), area: s.areaLabel }} />
          <ReportDialog target={reporting} onClose={() => setReporting(null)} onSent={() => setNotice('Thanks, we will review this.')} />
    </article>
  );
}
