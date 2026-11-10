import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { MotionRoot } from '../../lib/MotionRoot';
import { Sheet } from './Sheet';

function setup(snap: 'peek' | 'half' | 'full', onSnapChange = vi.fn()) {
  render(
    <MotionRoot>
      <Sheet snap={snap} onSnapChange={onSnapChange} label="Sparks" header={<b>4 Sparks near you</b>}>
        <p>list</p>
      </Sheet>
    </MotionRoot>,
  );
  return onSnapChange;
}

describe('Sheet', () => {
  it('is a labelled region exposing its snap state and content', () => {
    setup('half');
    const region = screen.getByRole('region', { name: 'Sparks' });
    expect(region).toHaveAttribute('data-snap', 'half');
    expect(screen.getByText('4 Sparks near you')).toBeInTheDocument();
    expect(screen.getByText('list')).toBeInTheDocument();
  });

  it('handle button cycles peek → half and reports expanded state', async () => {
    const onSnap = setup('peek');
    const handle = screen.getByRole('button', { name: /expand list/i });
    expect(handle).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(handle);
    expect(onSnap).toHaveBeenLastCalledWith('half');
  });

  it('cycles from half to full', async () => {
    const onSnap = setup('half');
    await userEvent.click(screen.getByRole('button', { name: /expand list/i }));
    expect(onSnap).toHaveBeenLastCalledWith('full');
  });

  it('labels the handle as collapse when full and cycles back to peek', async () => {
    const onSnap = setup('full');
    await userEvent.click(screen.getByRole('button', { name: /collapse list/i }));
    expect(onSnap).toHaveBeenLastCalledWith('peek');
  });

  it('publishes how much of the sheet is off-screen so the list can scroll to its last row', () => {
    setup('full');
    const full = screen.getByRole('region', { name: 'Sparks' }) as HTMLElement;
    expect(full.style.getPropertyValue('--sheet-hidden')).toBe('0px');
  });

  it('reports a positive hidden amount at half height and more at peek', () => {
    const hidden = (snap: 'peek' | 'half') => {
      const { unmount } = render(
        <MotionRoot>
          <Sheet snap={snap} onSnapChange={() => {}} label={`S-${snap}`}>
            <p>x</p>
          </Sheet>
        </MotionRoot>,
      );
      const v = parseInt((screen.getByRole('region', { name: `S-${snap}` }) as HTMLElement).style.getPropertyValue('--sheet-hidden'), 10);
      unmount();
      return v;
    };
    const half = hidden('half');
    expect(half).toBeGreaterThan(0);
    expect(hidden('peek')).toBeGreaterThan(half);
  });
});
