import { useMatch } from 'react-router-dom';
import { Button, Icon, LinkButton, Skeleton } from '../../design';
import { useBrowse } from '../shell/ShellContext';
import { SparkRow } from './SparkRow';

export function SparkList() {
  const { visibleSparks, sparks, loading, error, scope, setHoveredId, query, when, setWhen } = useBrowse();
  const selectedId = useMatch('/sparks/:id')?.params.id;

  if (error) {
    return (
      <p className="sp-state sp-state--error" role="alert">
        {error}
      </p>
    );
  }
  if (loading && sparks.length === 0) {
    return (
      <div className="sp-skeletons">
        {[0, 1, 2, 3].map((i) => (
          <div className="sp-skeletons__row" key={i}>
            <Skeleton width={40} height={40} radius={12} />
            <div style={{ flex: 1, display: 'grid', gap: 8 }}>
              <Skeleton width="60%" height={14} />
              <Skeleton width="40%" height={12} />
            </div>
          </div>
        ))}
      </div>
    );
  }
  if (visibleSparks.length === 0 && query.trim()) {
    return (
      <div className="sp-state">
        <Icon name="search" size={28} />
        <strong>{`No Sparks match “${query.trim()}”`}</strong>
        <span>Press Enter to look for a place with that name.</span>
      </div>
    );
  }
  if (visibleSparks.length === 0 && scope === 'mine') {
    return (
      <div className="sp-state">
        <Icon name="compass" size={28} />
        <strong>You haven't joined any Sparks yet</strong>
        <span>Join one nearby or start your own.</span>
      </div>
    );
  }
  if (visibleSparks.length === 0 && sparks.length > 0 && when !== 'any') {
    // Sparks exist, the time filter is hiding them all
    const label = { now: 'right now', today: 'today', weekend: 'this weekend' }[when];
    return (
      <div className="sp-state">
        <Icon name="compass" size={28} />
        <strong>No Sparks {label}</strong>
        <span>Try a wider time.</span>
        <Button variant="secondary" size="sm" onClick={() => setWhen('any')}>Any time</Button>
      </div>
    );
  }
  if (visibleSparks.length === 0) {
    return (
      <div className="sp-state">
        <Icon name="compass" size={28} />
        <strong>No Sparks nearby yet</strong>
        <span>Be the first to start one.</span>
        <LinkButton to="/create" icon="plus" size="sm">
          Create Spark
        </LinkButton>
      </div>
    );
  }
  return (
    <ul className="sp-list">
      {visibleSparks.slice(0, 100).map((s, i) => (
        <SparkRow key={s.id} spark={s} index={i} selected={s.id === selectedId} onHover={setHoveredId} />
      ))}
    </ul>
  );
}
