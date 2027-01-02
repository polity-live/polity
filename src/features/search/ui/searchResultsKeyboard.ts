import type { KeyboardEvent } from 'react';

const pagingKeys = ['PageDown', 'PageUp', 'Home', 'End'];
const editingControls =
  'input, textarea, select, [contenteditable], [role="combobox"], [role="menu"]';

const cardTitle = '[data-timeline-card-header] h3 > :is(a[href],button:enabled)';
const cardLink = '[data-link-surface-primary]';
const arrows = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

// Virtual lanes have unequal widths and independent heights. Follow the
// physical column, then the closest card in the adjacent column.
function moveInMasonry(row: HTMLElement, key: string, results: HTMLElement) {
  const lane = row.parentElement;
  if (!lane) return;
  const vertical = key === 'ArrowUp' || key === 'ArrowDown';
  const backwards = vertical
    ? key === 'ArrowUp'
    : (key === 'ArrowLeft') !== (getComputedStyle(lane).direction === 'rtl');
  const column = vertical
    ? lane
    : backwards
      ? lane.previousElementSibling
      : lane.nextElementSibling;
  if (!column) return;

  const bounds = row.getBoundingClientRect();
  const viewport = results.getBoundingClientRect();
  const center =
    (Math.max(bounds.top, viewport.top) + Math.min(bounds.bottom, viewport.bottom)) / 2;
  let best: HTMLElement | null = null;
  let distance = Infinity;
  for (const candidate of column.children) {
    if (candidate === row || !candidate.hasAttribute('data-search-document-id')) continue;
    const rect = candidate.getBoundingClientRect();
    if (vertical && (backwards ? rect.top >= bounds.top : rect.top <= bounds.top)) continue;
    const gap = Math.max(0, rect.top - center, center - rect.bottom);
    if (gap >= distance || !rect.height) continue;
    const link =
      candidate.querySelector<HTMLElement>(cardTitle) ??
      candidate.querySelector<HTMLElement>(cardLink);
    if (
      !link ||
      link.tabIndex < 0 ||
      !link.getClientRects().length ||
      link.closest('[inert], [aria-hidden=true]')
    )
      continue;
    best = link;
    distance = gap;
  }
  if (!best) return;
  best.focus({ preventScroll: true });
  best
    .closest('[data-search-document-id]')
    ?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  // A long result may be taller than the viewport.
  best.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
}

export function handleSearchResultsKeyDown(event: KeyboardEvent<HTMLDivElement>) {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
    return;
  }

  const results = event.currentTarget;
  const target = event.target as HTMLElement;
  const row = target.closest<HTMLElement>('[data-search-document-id]');
  if (
    row?.closest('[data-search-masonry]') &&
    arrows.includes(event.key) &&
    target.matches(cardLink + ', ' + cardTitle) &&
    !target.closest(editingControls)
  ) {
    event.preventDefault();
    event.stopPropagation();
    moveInMasonry(row, event.key, results);
    return;
  }
  if (
    event.key === ' ' &&
    !event.repeat &&
    target.matches('a[href], [role="link"]') &&
    !target.closest(editingControls)
  ) {
    const primary = row?.querySelector('a[href], [role="link"]');
    const trigger = row?.querySelector<HTMLButtonElement>(
      '[data-workspace-preview-button]:not(:disabled)'
    );
    if (trigger && (target === primary || target.matches(cardTitle))) {
      event.preventDefault();
      event.stopPropagation();
      trigger.click();
      return;
    }
  }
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
