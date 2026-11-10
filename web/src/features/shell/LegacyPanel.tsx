import type { ReactNode } from 'react';
import { Icon, LinkButton } from '../../design';

/** Hosts a not-yet-redesigned page (plan 2 replaces these) on a readable light surface. */
export function LegacyPanel({ children }: { children: ReactNode }) {
  return (
    <div className="sp-legacy">
      <LinkButton to="/" variant="ghost" size="sm">
        <Icon name="chevron-left" size={16} />
        Back to Sparks
      </LinkButton>
      {children}
    </div>
  );
}
