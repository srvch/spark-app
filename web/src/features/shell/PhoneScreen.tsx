import type { ReactNode } from 'react';
import { m, type TargetAndTransition } from 'motion/react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Icon } from '../../design';
import { SPRING_PANEL } from '../../lib/motion';

/**
 * How a phone screen arrives:
 * explore = the map with the Sparks sheet (the home screen),
 * tab = Inbox or Profile (full screen, tab bar stays),
 * modal = Create (slides up, closed with a cross),
 * push = a Spark, a person, the dashboard or moderation (slides in, back arrow).
 */
export type ScreenKind = 'explore' | 'tab' | 'modal' | 'push';

export function screenKind(pathname: string): ScreenKind {
  if (pathname === '/') return 'explore';
  if (pathname === '/inbox' || pathname === '/profile') return 'tab';
  if (pathname === '/create') return 'modal';
  return 'push';
}

const TITLES: [prefix: string, title: string][] = [
  ['/create', 'New Spark'],
  ['/inbox', 'Inbox'],
  ['/profile', 'My Profile'],
  ['/host', 'Your dashboard'],
  ['/admin', 'Moderation'],
  ['/people/', 'Profile'],
  ['/sparks/', 'Spark'],
];

export function screenTitle(pathname: string): string {
  if (/^\/sparks\/[^/]+\/chat$/.test(pathname)) return 'Chat';
  return TITLES.find(([prefix]) => pathname === prefix || pathname.startsWith(prefix))?.[1] ?? 'Spark';
}

const MOTION: Record<Exclude<ScreenKind, 'explore'>, { initial: TargetAndTransition; animate: TargetAndTransition; exit: TargetAndTransition }> = {
  tab: { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } },
  push: { initial: { x: '100%' }, animate: { x: 0 }, exit: { x: '-30%' } },
  modal: { initial: { y: '100%' }, animate: { y: 0 }, exit: { y: '100%' } },
};

/** Going back: step back in history when there is some, otherwise home (a page opened by a link has no history). */
export function useGoBack(): () => void {
  const navigate = useNavigate();
  return () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) navigate(-1);
    else navigate('/');
  };
}

/** One full screen on a phone: a title bar with a back arrow or a cross, then the page. */
export function PhoneScreen({ kind, content }: { kind: Exclude<ScreenKind, 'explore'>; content: ReactNode }) {
  const { pathname } = useLocation();
  const goBack = useGoBack();
  const title = screenTitle(pathname);
  const motion = MOTION[kind];
  return (
    <m.section
      className={`sp-screen sp-screen--${kind}`}
      aria-label={title}
      initial={motion.initial}
      animate={motion.animate}
      exit={motion.exit}
      transition={SPRING_PANEL}
    >
      {kind !== 'tab' && (
        <header className="sp-screen__bar">
          <button type="button" className="sp-screen__btn" onClick={goBack} aria-label={kind === 'modal' ? 'Close' : 'Back'}>
            <Icon name={kind === 'modal' ? 'close' : 'chevron-left'} size={22} />
          </button>
          <h1 className="sp-screen__title">{title}</h1>
          <span className="sp-screen__btn" aria-hidden="true" />
        </header>
      )}
      <div className="sp-screen__body">{content}</div>
    </m.section>
  );
}
