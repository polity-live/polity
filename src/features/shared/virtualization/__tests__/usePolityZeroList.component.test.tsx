/* @vitest-environment jsdom */

import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  useHistoryScrollState: vi.fn(),
  useZeroVirtualizer: vi.fn(),
  useZeroWindowVirtualizer: vi.fn(),
}));

vi.mock('@rocicorp/zero-virtual/react', () => ({
  useZeroVirtualizer: mocks.useZeroVirtualizer,
  useZeroWindowVirtualizer: mocks.useZeroWindowVirtualizer,
}));

vi.mock('../usePolityHistoryScrollState', () => ({
  usePolityHistoryScrollState: mocks.useHistoryScrollState,
}));

import { usePolityZeroList, usePolityZeroWindowList } from '../usePolityZeroList';

const virtualizerResult = {
  items: [],
  spaceBefore: 0,
  spaceAfter: 0,
  complete: true,
  rowsEmpty: true,
  total: 0,
};

function listOptions<TContext>(listContextParams: TContext) {
  return {
    scrollStateKey: 'members',
    listContextParams,
    getScrollElement: () => null,
    estimateSize: () => 68,
    getPageQuery: vi.fn(),
    getSingleQuery: vi.fn(),
    getRowKey: (row: { id: string }) => row.id,
    toStartRow: (row: { id: string }) => ({ id: row.id }),
  };
}

function capturedContext(mock: typeof mocks.useZeroVirtualizer): unknown {
  return mock.mock.calls.at(-1)?.[0]?.listContextParams;
}

describe('Polity zero-virtual list context identity', () => {
  beforeEach(() => {
    mocks.useHistoryScrollState.mockReset();
    mocks.useHistoryScrollState.mockReturnValue([null, vi.fn()]);
    mocks.useZeroVirtualizer.mockReset();
    mocks.useZeroVirtualizer.mockReturnValue(virtualizerResult);
    mocks.useZeroWindowVirtualizer.mockReset();
    mocks.useZeroWindowVirtualizer.mockReturnValue(virtualizerResult);
  });

  it('keeps the contained-list context reference for equal content', () => {
    let context = { query: '', roleIds: ['role-1'] };
    const { rerender } = renderHook(() => usePolityZeroList(listOptions(context)));
    const initialContext = capturedContext(mocks.useZeroVirtualizer);

    context = { query: '', roleIds: ['role-1'] };
    rerender();

    expect(capturedContext(mocks.useZeroVirtualizer)).toBe(initialContext);

    context = { query: 'alice', roleIds: ['role-1'] };
    rerender();

    expect(capturedContext(mocks.useZeroVirtualizer)).toBe(context);
    expect(capturedContext(mocks.useZeroVirtualizer)).not.toBe(initialContext);
  });

  it('keeps the window-list context reference for equal content', () => {
    let context = { threadId: 'thread-1', sort: 'recent' };
    const { rerender } = renderHook(() => usePolityZeroWindowList(listOptions(context)));
    const initialContext = capturedContext(mocks.useZeroWindowVirtualizer);

    context = { threadId: 'thread-1', sort: 'recent' };
    rerender();

    expect(capturedContext(mocks.useZeroWindowVirtualizer)).toBe(initialContext);
  });

  it('restores both lists from the beginning when they were at the top', () => {
    const savedState = {
      anchor: { kind: 'forward', index: 1, startRow: { id: 'previous-first-row' } },
      estimatedTotal: 1,
      hasReachedStart: true,
      hasReachedEnd: true,
      scrollTop: 0,
    };
    mocks.useHistoryScrollState.mockReturnValue([savedState, vi.fn()]);
    renderHook(() => usePolityZeroList(listOptions({})));
    renderHook(() => usePolityZeroWindowList(listOptions({})));

    for (const virtualizer of [mocks.useZeroVirtualizer, mocks.useZeroWindowVirtualizer]) {
      expect(virtualizer.mock.lastCall?.[0].scrollState).toEqual({
        ...savedState,
        anchor: { kind: 'forward', index: 0 },
      });
    }
  });

  it('preserves a saved cursor below the top and a permalink at the top', () => {
    const savedState = {
      anchor: { kind: 'forward', index: 12, startRow: { id: 'middle-row' } },
      estimatedTotal: 26,
      hasReachedStart: true,
      hasReachedEnd: true,
      scrollTop: 800,
    };
    mocks.useHistoryScrollState.mockReturnValue([savedState, vi.fn()]);
    const list = renderHook(() => usePolityZeroList(listOptions({})));
    expect(mocks.useZeroVirtualizer.mock.lastCall?.[0].scrollState).toBe(savedState);

    const permalinkState = {
      ...savedState,
      scrollTop: 0,
      anchor: { kind: 'permalink', index: 12, id: 'middle-row' },
    };
    mocks.useHistoryScrollState.mockReturnValue([permalinkState, vi.fn()]);
    list.rerender();
    expect(mocks.useZeroVirtualizer.mock.lastCall?.[0].scrollState).toBe(permalinkState);
  });

  it('preserves identity changes for non-serializable contexts', () => {
    let context = { query: '', transform: () => 'first' };
    const { rerender } = renderHook(() => usePolityZeroList(listOptions(context)));
    const initialContext = capturedContext(mocks.useZeroVirtualizer);

    context = { query: '', transform: () => 'second' };
    rerender();

    expect(capturedContext(mocks.useZeroVirtualizer)).toBe(context);
    expect(capturedContext(mocks.useZeroVirtualizer)).not.toBe(initialContext);
  });

  it('preserves non-finite numeric contexts instead of caching them', () => {
    let context = { score: Number.NaN };
    const { rerender } = renderHook(() => usePolityZeroList(listOptions(context)));
    const initialContext = capturedContext(mocks.useZeroVirtualizer);

    context = { score: Number.POSITIVE_INFINITY };
    rerender();
    expect(capturedContext(mocks.useZeroVirtualizer)).toBe(context);
    expect(capturedContext(mocks.useZeroVirtualizer)).not.toBe(initialContext);
  });
});
