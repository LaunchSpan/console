import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { Ellipsis, type LucideIcon } from 'lucide-react';

export interface MenuAction {
  label: string;
  icon: LucideIcon;
  select: () => void;
  destructive?: boolean;
}

export function ActionMenu({ label, actions }: { label: string; actions: MenuAction[] }) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (event.target instanceof Node && menu.current?.contains(event.target)) return;
      menu.current?.hidePopover();
    };
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => {
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [open]);

  function show(focusLast = false) {
    const popover = menu.current;
    const button = trigger.current;
    if (!popover || !button || popover.matches(':popover-open')) return;
    const anchor = button.getBoundingClientRect();
    popover.showPopover();
    const { width, height } = popover.getBoundingClientRect();
    popover.style.left = `${Math.max(8, anchor.right - width)}px`;
    const below = anchor.bottom + 6;
    popover.style.top = `${below + height <= document.documentElement.clientHeight - 8 ? below : Math.max(8, anchor.top - height - 6)}px`;
    const items = popover.querySelectorAll<HTMLButtonElement>('[role="menuitem"]');
    items[focusLast ? items.length - 1 : 0]?.focus({ preventScroll: true });
  }

  function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
    const current = items.findIndex(item => item === document.activeElement);
    const last = items.length - 1;
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? last
      : event.key === 'ArrowDown' ? (current + 1) % items.length : current <= 0 ? last : current - 1;
    items[next]?.focus();
  }

  if (!actions.length) return null;
  return <>
    <button type="button" ref={trigger} className="button small action-menu-trigger" aria-label={label}
      aria-haspopup="menu" aria-expanded={open} aria-controls={id} popoverTarget={id} title={label}
      onClick={event => {
        event.preventDefault();
        if (menu.current?.matches(':popover-open')) menu.current.hidePopover();
        else show();
      }}
      onKeyDown={event => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          show(event.key === 'ArrowUp');
        }
      }}><Ellipsis size={17} /></button>
    <div ref={menu} id={id} role="menu" aria-label={label} popover="auto" className="action-menu"
      onToggle={event => setOpen(event.currentTarget.matches(':popover-open'))}
      onKeyDown={moveFocus} onBlur={event => {
        if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)
          && event.relatedTarget !== trigger.current) event.currentTarget.hidePopover();
      }}>
      {actions.map(({ icon: Icon, label: itemLabel, select, destructive }) =>
        <button key={itemLabel} type="button" role="menuitem" tabIndex={-1} className={destructive ? 'action-menu-danger' : undefined}
          onClick={() => { menu.current?.hidePopover(); trigger.current?.focus(); select(); }}><Icon size={15} />{itemLabel}</button>)}
    </div>
  </>;
}
