import { useEffect, useState } from 'react';
import { Outlet, useLocation, useMatch, useNavigate } from 'react-router-dom';
import { Modal, ThemeToggle } from '../../design';
import { useBreakpoint } from '../../lib/media';
import { MapCanvas } from '../map/MapCanvas';
import { BrowseFilters } from '../sparks/BrowseFilters';
import { BrowsePanel } from '../sparks/BrowsePanel';
import { useBrowseState } from '../sparks/useBrowseState';
import { ShellContext } from './ShellContext';
import { Sheet } from './Sheet';
import { SidePanel } from './SidePanel';
import type { Snap } from './sheetSnap';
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

  useEffect(() => {
    setSnap(isBrowse ? 'half' : 'full');
  }, [isBrowse]);

  return (
    <ShellContext.Provider value={browse}>
      <div className="sp-shell" data-bp={bp}>
        <MapCanvas
          sparks={browse.visibleSparks}
          selectedId={selectedId}
          hoveredId={browse.hoveredId}
          radiusM={browse.scope === 'nearby' ? browse.radiusKm * 1000 : undefined}
          center={browse.center}
          userLocation={browse.userLocation}
          onSelect={(id) => navigate(`/sparks/${id}`)}
        />
        {bp === 'phone' ? (
          <>
            {isBrowse && <BrowseFilters floating />}
            {isBrowse && <ThemeToggle floating />}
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
