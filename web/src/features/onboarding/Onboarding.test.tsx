import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BrowseState } from '../sparks/useBrowseState';
import { ShellContext } from '../shell/ShellContext';

const push = vi.hoisted(() => ({ enable: vi.fn() }));
vi.mock('../../push', () => ({ enablePush: (...a: unknown[]) => push.enable(...a), prefetchPushKey: () => Promise.resolve('k'), pushSupported: () => true }));
const install = vi.hoisted(() => ({ mode: 'none' as string, run: vi.fn() }));
vi.mock('./useInstallPrompt', () => ({ useInstallPrompt: () => ({ mode: install.mode, install: install.run }) }));

import { Onboarding } from './Onboarding';

const browse = (over: Partial<BrowseState> = {}) =>
  ({ centreOnMe: vi.fn(), userLocation: null, locationDenied: false, ...over }) as unknown as BrowseState;

function show(b: BrowseState = browse()) {
  const onFinish = vi.fn();
  const view = render(
    <ShellContext.Provider value={b}>
      <Onboarding onFinish={onFinish} />
    </ShellContext.Provider>,
  );
  return { onFinish, b, ...view };
}
const next = () => userEvent.click(screen.getByRole('button', { name: 'Next' }));

beforeEach(() => {
  push.enable.mockReset().mockResolvedValue('enabled');
  install.mode = 'none';
  install.run.mockReset();
});
afterEach(() => vi.restoreAllMocks());

describe('Onboarding', () => {
  it('opens on a welcome, with progress and a way to skip', () => {
    show();
    expect(screen.getByRole('heading', { name: 'Small meetups, close to you' })).toBeInTheDocument();
    expect(screen.getByText('Step 1 of 3')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Skip' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Back' })).not.toBeInTheDocument();
  });

  it('explains how it works, including that the venue comes after joining, and can go back', async () => {
    show();
    await next();
    expect(screen.getByRole('heading', { name: 'Join, then see the exact place' })).toBeInTheDocument();
    expect(screen.getByText('Step 2 of 3')).toBeInTheDocument();
    expect(screen.getByText(/exact venue is shared only with people who join/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('heading', { name: 'Small meetups, close to you' })).toBeInTheDocument();
  });

  it('skip finishes straight away', async () => {
    const { onFinish } = show();
    await userEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(onFinish).toHaveBeenCalledTimes(1);
  });

  it('closing the dialog counts as skipping', async () => {
    const { onFinish } = show();
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onFinish).toHaveBeenCalledTimes(1);
  });

  describe('last step', () => {
    async function toLastStep(b?: BrowseState) {
      const r = show(b);
      await next();
      await next();
      return r;
    }

    it('offers location and reminders, and finishes with Get started', async () => {
      const { onFinish } = await toLastStep();
      expect(screen.getByRole('heading', { name: 'Stay in the loop' })).toBeInTheDocument();
      expect(screen.getByText('Step 3 of 3')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Use my location' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Turn on reminders' })).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'Get started' }));
      expect(onFinish).toHaveBeenCalledTimes(1);
    });

    it('asks for location only when tapped, and reports it is on', async () => {
      const b = browse();
      const { rerender, onFinish } = await toLastStep(b);
      expect(b.centreOnMe).not.toHaveBeenCalled();
      await userEvent.click(screen.getByRole('button', { name: 'Use my location' }));
      expect(b.centreOnMe).toHaveBeenCalledTimes(1);
      rerender(
        <ShellContext.Provider value={browse({ userLocation: { lat: 1, lng: 2 } })}>
          <Onboarding onFinish={onFinish} />
        </ShellContext.Provider>,
      );
      // rerender remounts at step 1 only if the key changed; the step is kept, so the status shows:
      expect(await screen.findByText('Location is on')).toBeInTheDocument();
    });

    it('says so, kindly, when location is blocked', async () => {
      const b = browse({ locationDenied: true });
      await toLastStep(b);
      await userEvent.click(screen.getByRole('button', { name: 'Use my location' }));
      expect(await screen.findByText(/You can search for a place instead/i)).toBeInTheDocument();
    });

    it('turns on reminders and shows the result', async () => {
      await toLastStep();
      await userEvent.click(screen.getByRole('button', { name: 'Turn on reminders' }));
      expect(push.enable).toHaveBeenCalled();
      expect(await screen.findByText('Reminders are on')).toBeInTheDocument();
    });

    it('explains a denial and does not block finishing', async () => {
      push.enable.mockResolvedValue('denied');
      const { onFinish } = await toLastStep();
      await userEvent.click(screen.getByRole('button', { name: 'Turn on reminders' }));
      expect(await screen.findByText(/blocked in your browser settings/i)).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'Get started' }));
      expect(onFinish).toHaveBeenCalled();
    });

    it('on iPhone, explains Add to Home Screen instead of a button that cannot work', async () => {
      install.mode = 'ios';
      await toLastStep();
      expect(screen.getByText(/Add to Home Screen/i)).toBeInTheDocument();
    });

    it('where the browser offers it, has an Install app button', async () => {
      install.mode = 'prompt';
      await toLastStep();
      await userEvent.click(screen.getByRole('button', { name: 'Install app' }));
      expect(install.run).toHaveBeenCalled();
    });

    it('shows nothing about installing when there is nothing to do', async () => {
      install.mode = 'installed';
      await toLastStep();
      expect(screen.queryByText(/Add to Home Screen/i)).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Install app' })).not.toBeInTheDocument();
    });
  });
});
