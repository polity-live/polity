/* @vitest-environment jsdom */

import { act, cleanup, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { SearchListContext } from '../../types/search-document.types';

const mocks = vi.hoisted(() => ({
  useZeroVirtualizer: vi.fn(),
  usePolityZeroGrid: vi.fn(),
  useHistoryScrollState: vi.fn(() => [null, vi.fn()]),
}));

vi.mock('@rocicorp/zero-virtual/react', () => ({
  useZeroVirtualizer: mocks.useZeroVirtualizer,
}));

vi.mock('@rocicorp/zero/react', () => ({
  useQuery: () => [[]],
}));

vi.mock('@/features/shared/virtualization', () => ({
  usePolityHistoryScrollState: mocks.useHistoryScrollState,
  usePolityZeroGrid: mocks.usePolityZeroGrid,
}));

vi.mock('@/zero/queries', () => ({
  queries: {
    search: {
      searchDocumentPage: vi.fn(() => ({})),
      searchDocumentById: vi.fn(() => ({})),
    },
  },
}));

import {
  SEARCH_GRID_PAGE_SIZE,
  SEARCH_INITIAL_PAGE_LIMIT,
  createSearchDocumentPageArgs,
} from '@/zero/preloads/search-context';
import { queries } from '@/zero/queries';
import { useSpatialSearchController } from '../useSpatialSearchController';
import { useStableSearchListContext } from '../useStableSearchListContext';
import {
  getSearchGridLanes,
  useVirtualSearchGridController,
} from '../useVirtualSearchGridController';

const context: SearchListContext = {
  query: '',
  types: [],
  topics: [],
  createdAfter: null,
  engagement: 'all',
  sort: 'recent',
  snapshotAt: null,
};

describe('search virtualizer controller contracts', () => {
  afterEach(cleanup);

  beforeEach(() => {
    mocks.useZeroVirtualizer.mockReset();
    mocks.usePolityZeroGrid.mockReset();
    mocks.usePolityZeroGrid.mockReturnValue({
      virtualizer: {
        getVirtualItems: () => [],
        measure: vi.fn(),
        getTotalSize: () => 0,
        scrollToIndex: vi.fn(),
      },
      rowAt: vi.fn(),
      complete: true,
      rowsEmpty: true,
      total: 0,
    });

    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {
          return undefined;
        }
        disconnect() {
          return undefined;
        }
      }
    );
  });

  it('preserves list-context identity when only array references change', () => {
    let nextContext = context;
    const { result, rerender } = renderHook(() => useStableSearchListContext(nextContext));
    const initial = result.current;

    nextContext = { ...context, types: [], topics: [] };
    rerender();

    expect(result.current).toBe(initial);
  });

  it('uses one bounded initial window matching the preload before responsive layout', () => {
    renderHook(() => useVirtualSearchGridController({ context }));
    const options = mocks.usePolityZeroGrid.mock.calls.at(-1)![0];
    expect(options.minPageSize).toBe(SEARCH_GRID_PAGE_SIZE);
    expect(options.maxPageSize).toBe(SEARCH_GRID_PAGE_SIZE);
    options.getPageQuery({
      limit: SEARCH_INITIAL_PAGE_LIMIT,
      start: null,
      dir: 'forward',
      settled: false,
    });
    expect(queries.search.searchDocumentPage).toHaveBeenLastCalledWith(
      createSearchDocumentPageArgs({})
    );
    // Object equality ignores key order, but the wire request must reuse the
    // preload's actual serialized arguments instead of registering another ID.
    expect(
      JSON.stringify(vi.mocked(queries.search.searchDocumentPage).mock.calls.at(-1)?.[0])
    ).toBe(JSON.stringify(createSearchDocumentPageArgs({})));
  });
  it('keeps compact and card scroll positions separate across view changes', () => {
    const virtualizer = {
      getVirtualItems: () => [{ key: 'row', index: 4, start: 400, end: 500, size: 100, lane: 0 }],
      measure: vi.fn(),
      getTotalSize: () => 700,
      scrollToIndex: vi.fn(),
    };
    mocks.usePolityZeroGrid.mockReturnValue({
      virtualizer,
      rowAt: vi.fn(),
      complete: true,
      rowsEmpty: false,
      total: 10,
    });
    const { rerender } = renderHook(
      ({ compact }) => useVirtualSearchGridController({ context, compact }),
      { initialProps: { compact: false } }
    );
    expect(mocks.useHistoryScrollState).toHaveBeenLastCalledWith('search-grid');
    expect(mocks.usePolityZeroGrid.mock.calls.at(-1)?.[0].overscan).toBe(1);
    rerender({ compact: true });
    expect(mocks.useHistoryScrollState).toHaveBeenLastCalledWith('search-compact');
    expect(mocks.usePolityZeroGrid.mock.calls.at(-1)?.[0].lanes).toBe(1);
    expect(mocks.usePolityZeroGrid.mock.calls.at(-1)?.[0].overscan).toBe(2);
    expect(virtualizer.scrollToIndex).toHaveBeenLastCalledWith(4, { align: 'start' });
    rerender({ compact: false });
    expect(mocks.useHistoryScrollState).toHaveBeenLastCalledWith('search-grid');
  });

  it('preserves the observed scroll anchor across lane and compact changes without reading outgoing DOM geometry', () => {
    let resized: ResizeObserverCallback | undefined;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: ResizeObserverCallback) {
          resized = callback;
        }
        observe() {
          return undefined;
        }
        disconnect() {
          return undefined;
        }
      }
    );
    const virtualizer = {
      scrollOffset: 0,
      getVirtualItems: () => [
        { key: 'top', index: 0, start: 0, end: 100, size: 100, lane: 0 },
        { key: 'middle', index: 1, start: 100, end: 300, size: 200, lane: 0 },
        { key: 'bottom', index: 2, start: 300, end: 600, size: 300, lane: 0 },
      ],
      measure: vi.fn(),
      getTotalSize: () => 600,
      scrollToIndex: vi.fn(),
    };
    mocks.usePolityZeroGrid.mockReturnValue({
      virtualizer,
      rowAt: vi.fn(),
      complete: true,
      rowsEmpty: false,
      total: 3,
    });
    function Probe({ compact = false }: { compact?: boolean }) {
      const controller = useVirtualSearchGridController({ context, compact });
      return <div ref={controller.parentRef} data-testid="observed-grid-parent" />;
    }
    const view = render(<Probe />);
    act(() =>
      resized?.([{ contentRect: { width: 1500 } } as ResizeObserverEntry], {} as ResizeObserver)
    );
    expect(mocks.usePolityZeroGrid.mock.calls.at(-1)?.[0].lanes).toBe(4);
    expect(mocks.usePolityZeroGrid.mock.calls.at(-1)?.[0].overscan).toBe(0);
    const readScrollTop = vi.fn(() => {
      throw new Error('Outgoing layout must not be read');
    });
    Object.defineProperty(screen.getByTestId('observed-grid-parent'), 'scrollTop', {
      get: readScrollTop,
    });
    virtualizer.scrollOffset = 350;
    act(() =>
      resized?.([{ contentRect: { width: 900 } } as ResizeObserverEntry], {} as ResizeObserver)
    );
    expect(mocks.usePolityZeroGrid.mock.calls.at(-1)?.[0].lanes).toBe(2);
    expect(virtualizer.scrollToIndex).toHaveBeenLastCalledWith(2, { align: 'start' });
    // A later observed scroll must replace the previous anchor, even when the
    // next layout switches the independent compact history lane.
    virtualizer.scrollOffset = 125;
    view.rerender(<Probe compact />);
    expect(mocks.usePolityZeroGrid.mock.calls.at(-1)?.[0].lanes).toBe(1);
    expect(virtualizer.scrollToIndex).toHaveBeenLastCalledWith(1, { align: 'start' });
    expect(readScrollTop).not.toHaveBeenCalled();
    view.unmount();
    expect(readScrollTop).not.toHaveBeenCalled();
  });

  it('consumes the zero-virtual 0.6 snapshot without a virtualizer property', () => {
    mocks.useZeroVirtualizer.mockReturnValue({
      items: [{ index: 2, key: 'row-2', row: undefined }],
      spaceBefore: 720,
      spaceAfter: 360,
      complete: false,
      rowsEmpty: false,
      total: undefined,
    });

    const { result } = renderHook(() => useSpatialSearchController({ context }));

    expect(result.current.cells).toEqual([{ index: 2, key: 'row-2', document: undefined }]);
    expect(result.current.lanes).toBe(1);
    expect(mocks.useZeroVirtualizer.mock.calls.at(-1)?.[0].layout).toBeTypeOf('function');
  });

  it('routes the responsive grid through the shared grid adapter', () => {
    const virtualizer = {
      getVirtualItems: () => [],
      measure: vi.fn(),
      getTotalSize: () => 0,
      scrollToIndex: vi.fn(),
    };
    mocks.usePolityZeroGrid.mockReturnValue({
      virtualizer,
      rowAt: vi.fn(),
      complete: true,
      rowsEmpty: true,
      total: 0,
    });

    const { result } = renderHook(() => useVirtualSearchGridController({ context }));

    expect(mocks.usePolityZeroGrid).toHaveBeenCalled();
    const options = mocks.usePolityZeroGrid.mock.calls.at(-1)?.[0];
    expect(options.minPageSize).toBe(SEARCH_GRID_PAGE_SIZE);
    expect(options.maxPageSize).toBe(SEARCH_GRID_PAGE_SIZE);
    expect(options.useFlushSync).toBe(false);
    expect(options.estimateSize()).toBe(376);
    expect(result.current.cells).toEqual([]);
    expect(result.current.totalHeight).toBe(0);
    expect(result.current).not.toHaveProperty('onScroll');
    expect(result.current).not.toHaveProperty('onMeasureElement');
  });

  it('keeps the responsive one-to-four lane breakpoints', () => {
    expect([
      getSearchGridLanes(699),
      getSearchGridLanes(700),
      getSearchGridLanes(1040),
      getSearchGridLanes(1440),
    ]).toEqual([1, 2, 3, 4]);
  });
});
