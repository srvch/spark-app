import { Segmented } from '../../design';
import type { Snap } from './sheetSnap';

/** Map: the whole screen is map. Split: map and list together. List: the whole screen is the list. */
export type BrowseView = 'map' | 'split' | 'list';

export const BROWSE_VIEW_OPTIONS: { value: BrowseView; label: string }[] = [
  { value: 'map', label: 'Map' },
  { value: 'split', label: 'Split' },
  { value: 'list', label: 'List' },
];

/** On a phone the sheet shows the view: peek leaves the map full, half splits it, full is the list. */
export function snapForView(view: BrowseView): Snap {
  return view === 'map' ? 'peek' : view === 'list' ? 'full' : 'half';
}

export function BrowseViewToggle({ value, onChange, className }: { value: BrowseView; onChange: (v: BrowseView) => void; className?: string }) {
  return (
    <div className={`sp-viewtoggle ${className ?? ''}`.trim()}>
      <Segmented label="Show" value={value} options={BROWSE_VIEW_OPTIONS} onChange={onChange} />
    </div>
  );
}
