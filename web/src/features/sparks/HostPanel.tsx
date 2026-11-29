import { useState } from 'react';
import { Badge, Button, Field } from '../../design';

export interface HostMember {
  userId: string;
  displayName: string | null;
  status: string;
  checkedIn?: boolean;
  noShow?: boolean;
}

export interface HostPanelProps {
  hostId: string;
  venueText?: string;
  members: HostMember[];
  busy: boolean;
  /** True once the Spark has ended; no-shows can only be marked then. */
  ended?: boolean;
  onSaveVenue: (venue: string) => Promise<boolean>;
  onCancelSpark: () => void;
  onAccept: (userId: string) => void;
  onDecline: (userId: string) => void;
  onRemove: (userId: string) => void;
  onNoShow?: (userId: string) => void;
}

export function HostPanel({ hostId, venueText = '', members, busy, ended = false, onSaveVenue, onCancelSpark, onAccept, onDecline, onRemove, onNoShow }: HostPanelProps) {
  const [editing, setEditing] = useState(false);
  const [venue, setVenue] = useState(venueText);

  return (
    <section className="sp-host" aria-label="Manage this Spark">
      <h2 className="sp-section-title">Manage</h2>
      {editing ? (
        <div className="sp-host__edit">
          <Field label="Exact venue">
            <input className="sp-input" value={venue} maxLength={200} onChange={(e) => setVenue(e.target.value)} />
          </Field>
          <div className="sp-actions">
            <Button
              disabled={busy}
              onClick={async () => {
                if (await onSaveVenue(venue)) setEditing(false);
              }}
            >
              Save
            </Button>
            <Button variant="secondary" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div className="sp-actions">
          <Button variant="secondary" icon="map-pin" onClick={() => setEditing(true)}>
            Edit venue
          </Button>
          <Button
            variant="danger"
            disabled={busy}
            onClick={() => {
              if (window.confirm('Cancel this Spark and notify everyone?')) onCancelSpark();
            }}
          >
            Cancel Spark
          </Button>
        </div>
      )}

      <h3 className="sp-section-title">People</h3>
      <ul className="sp-people">
        {members.map((m) => (
          <li className="sp-person" key={m.userId}>
            <span className="sp-person__avatar" aria-hidden="true">
              {(m.displayName ?? '?').slice(0, 1).toUpperCase()}
            </span>
            <span className="sp-person__name">{m.displayName ?? 'Someone'}</span>
            <Badge tone={m.status === 'joined' ? 'ok' : 'info'}>{m.status === 'requested' ? 'Requested' : 'Joined'}</Badge>
            {m.userId !== hostId && m.status === 'requested' && (
              <span className="sp-person__actions">
                <Button size="sm" disabled={busy} onClick={() => onAccept(m.userId)}>
                  Accept
                </Button>
                <Button size="sm" variant="secondary" disabled={busy} onClick={() => onDecline(m.userId)}>
                  Decline
                </Button>
              </span>
            )}
            {m.noShow && <Badge tone="info">No-show</Badge>}
            {m.userId !== hostId && m.status === 'joined' && (
              <span className="sp-person__actions">
                {ended && !m.checkedIn && !m.noShow && onNoShow && (
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => onNoShow(m.userId)}>
                    Didn't show
                  </Button>
                )}
                <Button size="sm" variant="secondary" disabled={busy} onClick={() => onRemove(m.userId)}>
                  Remove
                </Button>
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
