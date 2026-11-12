import { useState } from 'react';
import { Button, Icon, Modal } from '../../design';
import { enablePush, prefetchPushKey, pushSupported } from '../../push';
import { useBrowseOptional } from '../shell/ShellContext';
import { useInstallPrompt } from './useInstallPrompt';
import './onboarding.css';

const STEPS = 3;
type Reminders = 'idle' | 'busy' | 'enabled' | 'denied' | 'unsupported' | 'unavailable' | 'error';

export function Onboarding({ onFinish }: { onFinish: () => void }) {
  const [step, setStep] = useState(1);
  const browse = useBrowseOptional();
  const { mode, install } = useInstallPrompt();
  const [askedLocation, setAskedLocation] = useState(false);
  const [reminders, setReminders] = useState<Reminders>('idle');

  function askLocation() {
    setAskedLocation(true);
    browse?.centreOnMe();
  }

  async function askReminders() {
    setReminders('busy');
    try {
      const r = await enablePush();
      setReminders(r);
    } catch {
      setReminders('error');
    }
  }

  const locationOn = !!browse?.userLocation;
  return (
    <Modal open onOpenChange={(open) => !open && onFinish()} title="Welcome to Spark" variant="dialog">
      <div className="sp-onb">
        <div className="sp-onb__top">
          <span className="sp-onb__dots" aria-hidden="true">
            {Array.from({ length: STEPS }, (_, i) => (
              <span key={i} className={i + 1 === step ? 'is-on' : ''} />
            ))}
          </span>
          <span className="sp-sr-only">{`Step ${step} of ${STEPS}`}</span>
          <Button variant="ghost" size="sm" onClick={onFinish}>
            Skip
          </Button>
        </div>

        {step === 1 && (
          <section className="sp-onb__step">
            <div className="sp-onb__art" aria-hidden="true">
              <span className="sp-onb__ring" />
              <span className="sp-onb__pin">
                <Icon name="bolt" size={22} strokeWidth={2} />
              </span>
            </div>
            <header className="sp-pagehead">
              <span className="sp-eyebrow">Welcome</span>
              <h2 className="sp-title">Small meetups, close to you</h2>
              <p className="sp-pagehead__sub">Find a study jam, a game or a walk happening nearby, or start your own.</p>
            </header>
          </section>
        )}

        {step === 2 && (
          <section className="sp-onb__step">
            <header className="sp-pagehead">
              <span className="sp-eyebrow">How it works</span>
              <h2 className="sp-title">Join, then see the exact place</h2>
            </header>
            <ol className="sp-onb__list">
              <li>Browse the map for Sparks near you.</li>
              <li>Join, or ask the host if they approve people.</li>
              <li>The exact venue is shared only with people who join.</li>
            </ol>
          </section>
        )}

        {step === 3 && (
          <section className="sp-onb__step">
            <header className="sp-pagehead">
              <span className="sp-eyebrow">Before you start</span>
              <h2 className="sp-title">Stay in the loop</h2>
            </header>

            <div className="sp-onb__action">
              <Icon name="locate" size={20} />
              <div>
                <strong>Find Sparks around you</strong>
                {locationOn ? (
                  <p className="sp-muted">Location is on</p>
                ) : askedLocation && browse?.locationDenied ? (
                  <p className="sp-muted">Location is blocked or unavailable. You can search for a place instead.</p>
                ) : askedLocation ? (
                  <p className="sp-muted" role="status">
                    Looking for you…
                  </p>
                ) : (
                  <Button variant="secondary" size="sm" onClick={askLocation}>
                    Use my location
                  </Button>
                )}
              </div>
            </div>

            <div className="sp-onb__action">
              <Icon name="bell" size={20} />
              <div>
                <strong>Get a nudge before a Spark starts</strong>
                {reminders === 'enabled' ? (
                  <p className="sp-muted">Reminders are on</p>
                ) : reminders === 'denied' ? (
                  <p className="sp-muted">Reminders are blocked in your browser settings. You can change this later in Profile.</p>
                ) : reminders === 'unsupported' ? (
                  <p className="sp-muted">Reminders need the Home Screen app on iPhone. See the tip below.</p>
                ) : reminders === 'unavailable' || reminders === 'error' ? (
                  <p className="sp-muted">Could not turn on reminders right now. You can try again in Profile.</p>
                ) : (
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={reminders === 'busy'}
                    onClick={() => {
                      if (pushSupported()) prefetchPushKey().catch(() => {});
                      void askReminders();
                    }}
                  >
                    Turn on reminders
                  </Button>
                )}
              </div>
            </div>

            {mode === 'ios' && <p className="sp-muted sp-onb__tip">Tip: tap Share, then Add to Home Screen, to get reminders on iPhone.</p>}
            {mode === 'prompt' && (
              <Button variant="ghost" size="sm" onClick={() => void install()}>
                <Icon name="plus" size={16} />
                Install app
              </Button>
            )}
          </section>
        )}

        <footer className="sp-onb__foot">
          {step > 1 && (
            <Button variant="ghost" onClick={() => setStep(step - 1)}>
              Back
            </Button>
          )}
          {step < STEPS ? (
            <Button size="lg" onClick={() => setStep(step + 1)}>
              Next
            </Button>
          ) : (
            <Button size="lg" onClick={onFinish}>
              Get started
            </Button>
          )}
        </footer>
      </div>
    </Modal>
  );
}
