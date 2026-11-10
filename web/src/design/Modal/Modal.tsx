import * as RadixDialog from '@radix-ui/react-dialog';
import type { ReactNode } from 'react';
import { Icon } from '../Icon/Icon';
import './Modal.css';

export interface ModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  variant: 'dialog' | 'drawer';
  children: ReactNode;
}

/** Accessible modal (focus trap, Escape, aria-modal via Radix) styled as a centred dialog or a right drawer. */
export function Modal({ open, onOpenChange, title, variant, children }: ModalProps) {
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="sp-overlay" />
        <RadixDialog.Content className={variant === 'drawer' ? 'sp-drawer' : 'sp-dialog'} aria-describedby={undefined}>
          <RadixDialog.Title className="sp-sr-only">{title}</RadixDialog.Title>
          <RadixDialog.Close className="sp-modal__close" aria-label="Close">
            <Icon name="close" size={18} />
          </RadixDialog.Close>
          <div className="sp-modal__scroll">{children}</div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
