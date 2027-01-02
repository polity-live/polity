import { useEffect, useRef, type PointerEvent } from 'react';

const previewSelector = '[data-workspace-preview-button]:not(:disabled)';
const otherControls =
  'input, textarea, select, [contenteditable], [role="menu"], [role="dialog"], [data-swipe-lock], summary, label, video, audio';

function previewIdentity(row: Element) {
  return (
    row.getAttribute('data-search-document-id') ??
    row.getAttribute('data-timeline-item-id') ??
    row.getAttribute('data-notification-id')
  );
}

/** Delegate to the existing preview trigger. Never capture the pointer or cancel scrolling. */
export function usePreviewGestures() {
  const press = useRef<{ id: number; x: number; y: number; timer: number } | null>(null);
  const consumed = useRef<{ row: Element; until: number } | null>(null);
  function cancel() {
    if (press.current) window.clearTimeout(press.current.timer);
    press.current = null;
  }
  useEffect(() => cancel, []);
  function onPointerDownCapture(event: PointerEvent<HTMLElement>) {
    cancel();
    consumed.current = null;
    if (event.pointerType !== 'touch' || !event.isPrimary || event.button !== 0) return;
    const target = event.target;
    if (
      !(target instanceof Element) ||
      target.closest(
        otherControls +
          ', a:not([data-link-surface-primary]), button, [role="button"], [role="link"]'
      )
    )
      return;
    const row = target.closest(
      '[data-search-document-id], [data-timeline-item-id], [data-notification-id]'
    );
    const button = row?.querySelector<HTMLButtonElement>(previewSelector);
    if (!row || !button) return;
    const identity = previewIdentity(row);
    press.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      timer: window.setTimeout(() => {
        press.current = null;
        if (!row.isConnected || !row.contains(button) || !window.getSelection()?.isCollapsed)
          return;
        if (identity !== previewIdentity(row)) return;
        consumed.current = { row, until: Date.now() + 1000 };
        button.click();
      }, 480),
    };
  }
  return {
    onPointerDownCapture,
    onPointerMoveCapture(event: PointerEvent<HTMLElement>) {
      const current = press.current;
      if (
        current &&
        (event.pointerId !== current.id ||
          Math.hypot(event.clientX - current.x, event.clientY - current.y) > 9)
      )
        cancel();
    },
    onPointerCancelCapture: cancel,
    onPointerUpCapture: cancel,
    onScrollCapture: cancel,
    onClickCapture(event: React.MouseEvent<HTMLElement>) {
      const previous = consumed.current;
      if (!previous || event.detail === 0 || !(event.target instanceof Node)) return;
      consumed.current = null;
      if (previous.until > Date.now() && previous.row.contains(event.target)) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
  };
}
