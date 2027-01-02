import { useRef, type TouchEvent } from 'react';

/** Only the visible title starts a pull. Native scrolling and zoom stay available in the body. */
export function usePreviewPull(close: () => void) {
  const start = useRef<{ x: number; y: number; reducedMotion: boolean } | null>(null);

  function cancel(event: TouchEvent<HTMLElement>) {
    if (!start.current) return;
    start.current = null;
    event.currentTarget.style.removeProperty('translate');
    delete event.currentTarget.dataset.pulling;
  }

  return {
    onTouchStart(event: TouchEvent<HTMLElement>) {
      cancel(event);
      if (event.touches.length !== 1 || !window.matchMedia('(max-width: 639px)').matches) return;
      const title =
        event.target instanceof Element && event.target.closest('[data-slot="dialog-title"]');
      if (!title || title.scrollTop > 0) return;
      const touch = event.touches[0];
      start.current = {
        x: touch.clientX,
        y: touch.clientY,
        reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      };
    },
    onTouchMove(event: TouchEvent<HTMLElement>) {
      const origin = start.current;
      if (!origin) return;
      if (event.touches.length !== 1) return cancel(event);
      const touch = event.touches[0];
      const dy = touch.clientY - origin.y;
      const dx = Math.abs(touch.clientX - origin.x);
      if (dy < -8 || dx > Math.max(12, dy)) return cancel(event);
      if (!origin.reducedMotion && (dy > 0 || event.currentTarget.hasAttribute('data-pulling'))) {
        event.currentTarget.dataset.pulling = '';
        event.currentTarget.style.translate = '0 ' + Math.max(0, dy) + 'px';
      }
    },
    onTouchEnd(event: TouchEvent<HTMLElement>) {
      const origin = start.current;
      if (!origin) return;
      cancel(event);
      const touch = event.changedTouches[0];
      if (!touch || event.touches.length > 0) return;
      const dy = touch.clientY - origin.y;
      if (dy >= 80 && dy > Math.abs(touch.clientX - origin.x) * 1.5) close();
    },
    onTouchCancel: cancel,
  };
}
