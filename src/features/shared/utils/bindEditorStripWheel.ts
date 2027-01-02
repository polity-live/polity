/** Mouse wheels can traverse overflowing tool rows. Leave trackpads and zoom gestures native. */
export function bindEditorStripWheel(strip: HTMLElement | null) {
  if (!strip) return;
  const scroll = (event: WheelEvent) => {
    if (
      event.defaultPrevented ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey ||
      event.deltaX ||
      !event.deltaY ||
      strip.scrollWidth <= strip.clientWidth ||
      (event.target instanceof Element &&
        event.target.closest('input, textarea, select, [contenteditable]'))
    )
      return;
    const distance =
      event.deltaMode === WheelEvent.DOM_DELTA_LINE
        ? 16
        : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
          ? strip.clientWidth
          : 1;
    const before = strip.scrollLeft;
    strip.scrollLeft += event.deltaY * distance;
    if (strip.scrollLeft !== before) event.preventDefault();
  };
  strip.addEventListener('wheel', scroll, { passive: false });
  return () => strip.removeEventListener('wheel', scroll);
}
