import { useEffect, useState } from 'react';
import { Outlet, useLocation, useMatch, useNavigate } from 'react-router-dom';
import { useBreakpoint } from '../../lib/media';
import { MapCanvas } from '../map/MapCanvas';
import { BrowseFilters } from '../sparks/BrowseFilters';
import { useBrowseState } from '../sparks/useBrowseState';
import { ShellContext } from './ShellContext';
import { Sheet } from './Sheet';
import { SidePanel } from './SidePanel';
import type { Snap } from './sheetSnap';
import { TabBar } from './TabBar';
import { TopActions } from './TopActions';
import './shell.css';

export function AppShell() {
  const bp = useBreakpoint();
  const browse = useBrowseState();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const selectedId = useMatch('/sparks/:id')?.params.id ?? null;
  const isBrowse = pathname === '/';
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
          center={browse.center}
          userLocation={browse.userLocation}
          onSelect={(id) => navigate(`/sparks/${id}`)}
        />
        {bp === 'phone' ? (
          <>
            {isBrowse && <BrowseFilters floating />}
            <Sheet snap={snap} onSnapChange={setSnap} label="Sparks">
              <Outlet />
            </Sheet>
            <TabBar />
          </>
        ) : (
          <>
            <TopActions />
            <SidePanel label="Sparks">
              <Outlet />
            </SidePanel>
          </>
        )}
      </div>
    </ShellContext.Provider>
  );
}
