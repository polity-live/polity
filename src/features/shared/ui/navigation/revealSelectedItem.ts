/** Ref callback for the selected item in a horizontal menu or tabs list. */
export function revealSelectedItem(item: HTMLElement | null) {
  const list = item?.closest<HTMLElement>('[data-horizontal-rail]');
  if (!item || !list) return;

  // Selection may precede a resize, e.g. rotation or a change to the menu width.
  // Only move the rail, never the outer page or keyboard focus.
  const reveal = () => {
    if (list.scrollWidth <= list.clientWidth) return;
    const { left, right } = item.getBoundingClientRect();
    // A sticky leading column (e.g. the hours in week view) obscures part of the rail.
    const inset = Number.parseFloat(getComputedStyle(list).scrollPaddingLeft) || 0;
    const start = list.getBoundingClientRect().left + list.clientLeft;
    const visibleLeft = start + inset + 4;
    const visibleRight = start + list.clientWidth - 4;
    const offset = left < visibleLeft ? left - visibleLeft : Math.max(0, right - visibleRight);
    if (offset !== 0) list.scrollLeft += offset;
  };
  reveal();
  if (typeof ResizeObserver === 'undefined') return;
  const observer = new ResizeObserver(reveal);
  observer.observe(list);
  observer.observe(item);
  return () => observer.disconnect();
}
