import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import Icon from './Icon';
import { tr } from '../utils/i18n';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
let locks = 0;

/** მოდალის ქცევა: ფოკუსი შიგნით რჩება, Escape ხურავს, ფონი არ სქროლდება, დახურვისას ფოკუსი უკან ბრუნდება */
export const useModal = (ref, onClose) => {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const root = ref.current;
    const previous = document.activeElement;
    if (locks++ === 0) document.body.classList.add('no-scroll');
    if (!root.contains(document.activeElement)) (root.querySelector('[data-autofocus]') || root).focus();
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close.current();
      }
      if (e.key !== 'Tab') return;
      const nodes = [...root.querySelectorAll(FOCUSABLE)].filter((n) => n.offsetParent !== null);
      if (!nodes.length) return;
      const [first, last] = [nodes[0], nodes[nodes.length - 1]];
      if (e.shiftKey ? document.activeElement === first || document.activeElement === root : document.activeElement === last) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    };
    root.addEventListener('keydown', onKey);
    return () => {
      root.removeEventListener('keydown', onKey);
      if (--locks === 0) document.body.classList.remove('no-scroll');
      previous?.focus?.({ preventScroll: true });
    };
  }, [ref]);
};

const Panel = ({ onClose, side, title, className = '', children, footer }) => {
  const ref = useRef(null);
  useModal(ref, onClose);
  return createPortal(
    <div className={`overlay overlay-${side}`} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`overlay-panel ${className}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}>
        <header className="overlay-head">
          <strong>{title}</strong>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={tr('დახურვა', 'Close')}>
            <Icon name="x" size={20} />
          </button>
        </header>
        <div className="overlay-body">{children}</div>
        {footer && <footer className="overlay-foot">{footer}</footer>}
      </div>
    </div>,
    document.body
  );
};

/** side: 'left' | 'right' (drawer) | 'center' (მოდალი) | 'full' (სრული ეკრანი) */
const Overlay = ({ open, ...props }) => (open ? <Panel {...props} /> : null);
export default Overlay;

/** ჩამოსაშლელი მენიუ: გარე დაჭერა და Escape ხურავს; Escape ფოკუსს აბრუნებს ღილაკზე */
export const useDismiss = (ref, open, close) => {
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => !ref.current?.contains(e.target) && close();
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      close();
      ref.current?.querySelector('[aria-expanded]')?.focus();
    };
    const onFocus = (e) => ref.current && !ref.current.contains(e.target) && close();
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    document.addEventListener('focusin', onFocus);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('focusin', onFocus);
    };
  }, [ref, open, close]);
};
