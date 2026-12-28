/* @vitest-environment jsdom */

import type { ScrollHistoryState } from '@rocicorp/zero-virtual/core';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { usePolityHistoryScrollState } from '../usePolityHistoryScrollState';

const position: ScrollHistoryState<string> = {
  anchor: { kind: 'forward', index: 10, startRow: 'cursor' },
  scrollTop: 780,
  estimatedTotal: 60,
  hasReachedStart: true,
  hasReachedEnd: false,
  listContextParams: { sort: 'recent' },
};

afterEach(() => {
  vi.unstubAllGlobals();
});

it('keeps independent positions per entry and restores them on Back without the Navigation API', async () => {
  vi.stubGlobal('navigation', undefined);
  window.history.replaceState(
    { __TSR_key: 'search', __TSR_index: 0, routerState: 1 },
    '',
    '/search'
  );
  const useSearchHistory = () => ({
    cards: usePolityHistoryScrollState<string>('search-grid'),
    compact: usePolityHistoryScrollState<string>('search-compact'),
  });
  const { result, rerender, unmount } = renderHook(useSearchHistory);
  const compactPosition = { ...position, scrollTop: 200 };

  act(() => {
    result.current.cards[1](position);
    result.current.compact[1](compactPosition);
  });
  rerender();
  expect(result.current.cards[0]).toBeNull();
  expect(window.history.state.routerState).toBe(1);
  expect(window.history.state.polityVirtualizerScroll).toEqual({
    'search-grid': position,
    'search-compact': compactPosition,
  });

  window.history.replaceState(
    { ...window.history.state, __TSR_key: 'search-replaced' },
    '',
    '/search?view=cards'
  );
  rerender();
  expect(result.current.cards[0]).toBeNull();

  unmount();
  window.history.pushState({ __TSR_key: 'detail', __TSR_index: 1 }, '', '/group/detail');
  window.history.back();
  await waitFor(() => expect(window.location.pathname).toBe('/search'));

  const restored = renderHook(useSearchHistory);
  expect(restored.result.current.cards[0]).toEqual(position);
  expect(restored.result.current.compact[0]).toEqual(compactPosition);
});
