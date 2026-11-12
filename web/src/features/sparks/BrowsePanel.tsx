import { Button, Icon } from '../../design';
import { useBreakpoint } from '../../lib/media';
import { useCountUp } from '../../lib/useCountUp';
import { useBrowse } from '../shell/ShellContext';
import { BrowseFilters, ScopeToggle } from './BrowseFilters';
import { SparkFlow } from './SparkFlow';
import { SparkList } from './SparkList';
import './sparks.css';

export function BrowsePanel() {
  const bp = useBreakpoint();
  const { visibleSparks, loading, scope, place, locationDenied, centreOnMe } = useBrowse();
  const count = visibleSparks.length;
  const shown = useCountUp(count);

  if (bp === 'phone') {
    return (
      <div className="sp-browse">
        <h1 className="sp-sr-only">Sparks near you</h1>
        <ScopeToggle />
        <p className="sp-browse__count">{loading && count === 0 ? 'Finding Sparks…' : `${shown} Spark${shown === 1 ? '' : 's'}${scope === 'mine' ? '' : ' near you'}`}</p>
        {locationDenied && (
          <div className="sp-locnote">
            <p className="sp-note">Location is off.</p>
            <Button variant="secondary" size="sm" onClick={centreOnMe}>
              Use my location
            </Button>
          </div>
        )}
        <SparkList />
      </div>
    );
  }
  return (
    <div className="sp-browse">
      <header className="sp-browse__head">
        <span className="sp-logo" aria-hidden="true">
          <Icon name="bolt" size={18} strokeWidth={2} />
        </span>
        <div className="sp-browse__titles">
          <span className="sp-eyebrow sp-eyebrow--live" aria-hidden="true">Live · {place.name}</span>
          <h1>Sparks near you</h1>
          <p className="sp-browse__sub">Small meetups happening around {place.name}.</p>
        </div>
        <span className="sp-browse__count">{shown}</span>
      </header>
      <SparkFlow />
      <BrowseFilters />
      <SparkList />
    </div>
  );
}
