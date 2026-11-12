import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { Outlet, useLocation, useMatch, useNavigate, useOutlet } from 'react-router-dom';
import { Icon, Modal } from '../../design';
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
import { BrowseViewToggle, snapForView, type BrowseView } from './BrowseView';
import { snapHeights, type Snap } from './sheetSnap';
import { TabBar } from './TabBar';
import { TopActions } from './TopActions';
import { PhoneScreen, screenKind } from './PhoneScreen';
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
  // On a phone each route is its own screen; the map and its sheet are the home screen only.
  const kind = screenKind(pathname);
  const outlet = useOutlet();
  const overlay = bp !== 'phone' ? OVERLAYS[pathname] : undefined;
  const [snap, setSnap] = useState<Snap>('half');
  const [view, setView] = useState<BrowseView>('split');
  const chooseView = (v: BrowseView) => {
    setView(v);
    setSnap(snapForView(v));
  };
  const viewportH = useViewportHeight();
  const [filtersBottom, setFiltersBottom] = useState(0);

  // What covers the map right now, so it centres on the part you can actually see.
  // Map view: the map alone, with nothing over it except a way back.
  const fullMap = isBrowse && view === 'map';

  const insets = useMemo(
    () =>
      shellInsets({
        bp,
        filtersBottom: bp === 'phone' && isBrowse && !fullMap && filtersBottom ? filtersBottom + 8 : 0,
        // At full height the sheet hides nearly all of the map: ignore it rather than squeeze the map into nothing.
        sheetVisible: bp === 'phone' && !fullMap && snap !== 'full' ? snapHeights(viewportH)[snap] : 0,
      }),
    [bp, isBrowse, fullMap, filtersBottom, snap, viewportH],
  );

  useEffect(() => {
    setSnap(isBrowse ? snapForView(view) : 'full');
  }, [isBrowse]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <ShellContext.Provider value={browse}>
      <OnboardingGate />
      <div className="sp-shell" data-bp={bp}>
        {(bp !== 'phone' || kind === 'explore') && (
        <MapCanvas
          sparks={browse.visibleSparks}
          selectedId={selectedId}
          hoveredId={browse.hoveredId}
          radiusM={browse.scope === 'nearby' ? browse.radiusKm * 1000 : undefined}
          center={browse.center}
          userLocation={browse.userLocation}
          insets={insets}
          onSelect={(id) => {
            // Tapping a pin on the full map brings the list back, with that Spark's details.
            if (fullMap) chooseView('split');
            navigate(`/sparks/${id}`);
          }}
          onLocate={browse.centreOnMe}
        />
        )}
        {fullMap && (
          <button type="button" className="sp-mapback" aria-label="Close map" onClick={() => chooseView('split')}>
            <Icon name="close" size={20} />
          </button>
        )}
        {bp === 'phone' ? (
          <>
            {kind === 'explore' && !fullMap && (
              <>
                <BrowseFilters floating onBottomChange={setFiltersBottom} />
                <Sheet
                  snap={snap}
                  onSnapChange={setSnap}
                  label="Sparks"
                  header={
                    <div className="sp-sheethead">
                      <BrowseViewToggle className="sp-viewtoggle--sheet" value={view} onChange={chooseView} />
                      {view === 'list' && (
                        <button type="button" className="sp-listclose sp-listclose--sheet" aria-label="Close list view" onClick={() => chooseView('split')}>
                          <Icon name="close" size={18} />
                        </button>
                      )}
                    </div>
                  }
                >
                  <Outlet />
                </Sheet>
              </>
            )}
            <AnimatePresence initial={false}>
              {kind !== 'explore' && <PhoneScreen key={pathname} kind={kind} content={outlet} />}
            </AnimatePresence>
            {((kind === 'explore' && !fullMap) || kind === 'tab') && <TabBar />}
          </>
        ) : (
          !fullMap && (
            <>
              <TopActions />
              {isBrowse && <BrowseViewToggle className="sp-viewtoggle--desktop" value={view} onChange={setView} />}
              <SidePanel label="Sparks" mode={isBrowse ? view : 'split'}>{overlay ? <BrowsePanel /> : <Outlet />}</SidePanel>
              {isBrowse && view === 'list' && (
                <button type="button" className="sp-listclose" aria-label="Close list view" onClick={() => setView('split')}>
                  <Icon name="close" size={18} />
                </button>
              )}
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
          )
        )}
      </div>
    </ShellContext.Provider>
  );
}
