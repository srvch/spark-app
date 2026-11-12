import { useEffect, useMemo, useState } from 'react';
import { Outlet, useLocation, useMatch, useNavigate } from 'react-router-dom';
import { Modal } from '../../design';
import { shellInsets } from '../../lib/mapInsets';
import { useBreakpoint } from '../../lib/media';
import { useViewportHeight } from '../../lib/useViewportHeight';
import { MapCanvas } from '../map/MapCanvas';
import { BrowseFilters } from '../sparks/BrowseFilters';
import { BrowsePanel } from '../sparks/BrowsePanel';
import { useBrowseState } from '../sparks/useBrowseState';
import { OnboardingGate } from '../onboarding/OnboardingGate';
import { ShellContext } from './ShellContext';
import { Sheet } from './Sheet';
import { SidePanel } from './SidePanel';
import { snapHeights, type Snap } from './sheetSnap';
import { TabBar } from './TabBar';
import { TopActions } from './TopActions';
import './shell.css';

/** Routes that open over the map as a dialog/drawer on tablet and desktop (a full sheet on phones). */
const OVERLAYS: Record<string, { title: string; variant: 'dialog' | 'drawer' }> = {
  '/create': { title: 'Create a Spark', variant: 'dialog' },
  '/inbox': { title: 'Inbox', variant: 'drawer' },
  '/profile': { title: 'My Profile', variant: 'drawer' },
};

export function AppShell() {
  const bp = useBreakpoint();
  const browse = useBrowseState();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const selectedId = useMatch('/sparks/:id')?.params.id ?? null;
  const isBrowse = pathname === '/';
  const overlay = bp !== 'phone' ? OVERLAYS[pathname] : undefined;
  const [snap, setSnap] = useState<Snap>('half');
  const viewportH = useViewportHeight();
  const [filtersBottom, setFiltersBottom] = useState(0);

  // What covers the map right now, so it centres on the part you can actually see.
  const insets = useMemo(
    () =>
      shellInsets({
        bp,
        filtersBottom: bp === 'phone' && isBrowse && filtersBottom ? filtersBottom + 8 : 0,
        // At full height the sheet hides nearly all of the map: ignore it rather than squeeze the map into nothing.
        sheetVisible: bp === 'phone' && snap !== 'full' ? snapHeights(viewportH)[snap] : 0,
      }),
    [bp, isBrowse, filtersBottom, snap, viewportH],
  );

  useEffect(() => {
    setSnap(isBrowse ? 'half' : 'full');
  }, [isBrowse]);

  return (
    <ShellContext.Provider value={browse}>
      <OnboardingGate />
      <div className="sp-shell" data-bp={bp}>
        <MapCanvas
          sparks={browse.visibleSparks}
          selectedId={selectedId}
          hoveredId={browse.hoveredId}
          radiusM={browse.scope === 'nearby' ? browse.radiusKm * 1000 : undefined}
          center={browse.center}
          userLocation={browse.userLocation}
          insets={insets}
          onSelect={(id) => navigate(`/sparks/${id}`)}
          onLocate={browse.centreOnMe}
        />
        {bp === 'phone' ? (
          <>
            {isBrowse && <BrowseFilters floating onBottomChange={setFiltersBottom} />}
            <Sheet snap={snap} onSnapChange={setSnap} label="Sparks">
              <Outlet />
            </Sheet>
            <TabBar />
          </>
        ) : (
          <>
            <TopActions />
            <SidePanel label="Sparks">{overlay ? <BrowsePanel /> : <Outlet />}</SidePanel>
            {overlay && (
              <Modal
                open
                onOpenChange={(open) => {
                  if (!open) navigate('/');
                }}
                title={overlay.title}
                variant={overlay.variant}
              >
                <Outlet />
              </Modal>
            )}
          </>
        )}
      </div>
    </ShellContext.Provider>
  );
}
