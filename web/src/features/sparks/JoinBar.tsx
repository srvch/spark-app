import { Badge, Button } from '../../design';
import { isJoinOpen } from '../../format';

export interface JoinBarSpark {
  status: string;
  startsAt: string;
  joinMode: 'instant' | 'approval';
  joinedCount: number;
  capacity: number;
  myStatus: string | null;
}

export interface JoinBarProps {
  spark: JoinBarSpark;
  busy: boolean;
  onJoin: () => void;
  onLeave: () => void;
}

/** The viewer's action for a Spark they do not host: join, request, leave, or why they cannot. */
export function JoinBar({ spark, busy, onJoin, onLeave }: JoinBarProps) {
  const open = isJoinOpen(spark);
  const full = spark.joinedCount >= spark.capacity;
  const can = spark.myStatus === null || spark.myStatus === 'left';

  return (
    <div className="sp-joinbar">
      {can && !open && <p className="sp-muted">Joining has closed for this Spark.</p>}
      {can && open && (
        <Button size="lg" onClick={onJoin} disabled={busy || (full && spark.joinMode === 'instant')}>
          {spark.joinMode === 'approval' ? 'Request to join' : full ? 'Spark is full' : 'Join Spark'}
        </Button>
      )}
      {spark.myStatus === 'requested' && <Badge tone="info" icon="clock">Request sent</Badge>}
      {spark.myStatus === 'joined' && <Badge tone="ok" icon="check">You&apos;re in</Badge>}
      {(spark.myStatus === 'joined' || spark.myStatus === 'requested') && (
        <Button variant="secondary" disabled={busy} onClick={onLeave}>
          {spark.myStatus === 'joined' ? 'Leave' : 'Withdraw request'}
        </Button>
      )}
      {spark.myStatus === 'declined' && <p className="sp-muted">Your request was declined.</p>}
      {spark.myStatus === 'removed' && <p className="sp-muted">You were removed from this Spark.</p>}
    </div>
  );
}
