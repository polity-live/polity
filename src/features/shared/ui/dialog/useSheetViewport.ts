import { useEffect } from 'react';

// iOS may shrink and pan the visual viewport without resizing the layout viewport.
// Keep the Radix portal mounted so the focused field and unsaved draft survive.
export function useSheetViewport() {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const style = document.documentElement.style;
    const sync = () => {
      if (viewport.scale !== 1 || window.innerWidth >= 640) {
        clear();
        return;
      }
      const inset = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      style.setProperty('--ui-keyboard', inset + 'px');
      style.setProperty('--ui-visible-height', viewport.height + 'px');
    };
    function clear() {
      style.removeProperty('--ui-keyboard');
      style.removeProperty('--ui-visible-height');
    }
    sync();
    viewport.addEventListener('resize', sync);
    viewport.addEventListener('scroll', sync);
    return () => {
      viewport.removeEventListener('resize', sync);
      viewport.removeEventListener('scroll', sync);
      clear();
    };
  }, []);
}
