import { useCallback, useEffect, useState } from 'react';

export type InstallMode = 'installed' | 'ios' | 'prompt' | 'none';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const isStandalone = (): boolean =>
  (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches) ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

const isIos = (): boolean => /iphone|ipad|ipod/i.test(navigator.userAgent);

/**
 * Where the app stands on "Add to Home Screen":
 *  installed: already running from the home screen
 *  prompt:    the browser offered an install (Android/desktop Chrome): we show our own button
 *  ios:       iPhone Safari can't be asked: show the Share → Add to Home Screen steps
 *  none:      nothing useful to say
 */
export function useInstallPrompt(): { mode: InstallMode; install: () => Promise<void> } {
  const [installed, setInstalled] = useState(isStandalone);
  const [offer, setOffer] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const onOffer = (e: Event) => {
      e.preventDefault(); // keep it for our own button instead of the browser's mini bar
      setOffer(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setOffer(null);
    };
    window.addEventListener('beforeinstallprompt', onOffer);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onOffer);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const install = useCallback(async () => {
    if (!offer) return;
    await offer.prompt();
    const choice = await offer.userChoice;
    setOffer(null);
    if (choice.outcome === 'accepted') setInstalled(true);
  }, [offer]);

  const mode: InstallMode = installed ? 'installed' : offer ? 'prompt' : isIos() ? 'ios' : 'none';
  return { mode, install };
}
