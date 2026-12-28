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
  if (pagingKeys.includes(event.key) && target !== results && !target.closest(editingControls)) {
    // Keep native scrolling on the results even after the focused card leaves the DOM.
    results.focus({ preventScroll: true });
    return;
  }

  if (event.key !== 'Tab' || target !== results) return;

  const viewport = results.getBoundingClientRect();
  const controls = results.querySelectorAll<HTMLElement>(
    '[data-search-document-id] :is(a[href], button:enabled, [tabindex])'
  );
  for (const control of controls) {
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
