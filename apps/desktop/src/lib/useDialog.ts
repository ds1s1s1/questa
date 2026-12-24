import { useEffect, useRef } from 'react';

/** Open dialogs, last one on top. Only the top one reacts to Esc and Tab. */
const openDialogs: symbol[] = [];
const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href], video[controls], [tabindex="0"]';

/** Keyboard behaviour of a modal: Esc closes, Tab stays inside, focus returns to where it was. */
export function useDialog<T extends HTMLElement = HTMLDivElement>(open: boolean, onClose: () => void) {
  const ref = useRef<T>(null);
  const latestClose = useRef(onClose);
  latestClose.current = onClose;

  useEffect(() => {
    if (!open) return;
    const id = Symbol('dialog');
    openDialogs.push(id);
    const previous = document.activeElement as HTMLElement | null;
    if (!ref.current?.contains(previous)) ref.current?.focus();

    const onKey = (e: KeyboardEvent) => {
      const root = ref.current;
      // defaultPrevented: a control inside, such as an open list, already used this key
      if (!root || e.defaultPrevented || openDialogs[openDialogs.length - 1] !== id) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        latestClose.current();
      } else if (e.key === 'Tab') {
        const items = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent);
        if (items.length === 0) return;
        const edge = e.shiftKey ? items[0] : items[items.length - 1];
        const active = document.activeElement;
        if (active === edge || active === root || !root.contains(active)) {
          e.preventDefault();
          (e.shiftKey ? items[items.length - 1] : items[0]).focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      openDialogs.splice(openDialogs.indexOf(id), 1);
      previous?.focus?.();
    };
  }, [open]);

  return { ref, role: 'dialog' as const, 'aria-modal': true as const, tabIndex: -1 };
}
