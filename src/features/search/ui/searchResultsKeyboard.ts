import type { KeyboardEvent } from 'react';

const pagingKeys = ['PageDown', 'PageUp', 'Home', 'End'];
const editingControls =
  'input, textarea, select, [contenteditable], [role="combobox"], [role="menu"]';

export function handleSearchResultsKeyDown(event: KeyboardEvent<HTMLDivElement>) {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
    return;
  }

  const results = event.currentTarget;
  const target = event.target as HTMLElement;
  if (pagingKeys.includes(event.key) && !target.closest(editingControls)) {
    // Keep focus on the list after the current card leaves the virtual window.
    if (target !== results) results.focus({ preventScroll: true });

    if (
      (event.key === 'PageDown' || event.key === 'PageUp') &&
      results.scrollHeight > results.clientHeight
    ) {
      // Apply every page key even while the browser is processing the preceding scroll.
      event.preventDefault();
      const direction = event.key === 'PageDown' ? 1 : -1;
      results.scrollBy({
        top: direction * Math.max(1, Math.floor(results.clientHeight * 0.875)),
        behavior: 'instant',
      });
    }
    return;
  }

  if (event.key !== 'Tab' || target !== results) return;

  const viewport = results.getBoundingClientRect();
  const controls = results.querySelectorAll<HTMLElement>(
    '[data-search-document-id] :is(a[href], button:enabled, [tabindex])'
  );
  // Masonry DOM order is lane-major. Enter the results in ranking order.
  const rank = (node: Element) =>
    Number(node.closest<HTMLElement>('[data-index]')?.dataset.index ?? 0);
  for (const control of Array.from(controls).sort((a, b) => rank(a) - rank(b))) {
    if (control.tabIndex < 0 || control.closest('[aria-hidden="true"], [inert]')) continue;
    const bounds = control.getBoundingClientRect();
    if (
      bounds.height === 0 ||
      bounds.bottom <= viewport.top ||
      bounds.top >= viewport.bottom ||
      getComputedStyle(control).visibility !== 'visible'
    ) {
      continue;
    }

    event.preventDefault();
    control.focus({ preventScroll: true });
    return;
  }
}
