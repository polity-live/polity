import {
  useZeroVirtualizer,
  useZeroWindowVirtualizer,
  type UseZeroVirtualizerOptions,
  type ZeroVirtualizerResult,
} from '@rocicorp/zero-virtual/react';
import { useMemo, useRef } from 'react';

import { usePolityHistoryScrollState } from './usePolityHistoryScrollState';

export type PolityZeroListOptions<TListContext, TRow, TStartRow> = Omit<
  UseZeroVirtualizerOptions<TListContext, TRow, TStartRow>,
  'scrollState' | 'onScrollStateChange'
> & {
  scrollStateKey: string;
};

function serializeListContext(value: unknown): string | undefined {
  try {
    return JSON.stringify(value, (_key, nestedValue: unknown) => {
      if (
        nestedValue === undefined ||
        typeof nestedValue === 'function' ||
        typeof nestedValue === 'symbol' ||
        typeof nestedValue === 'bigint' ||
        (typeof nestedValue === 'number' && !Number.isFinite(nestedValue))
      ) {
        throw new TypeError('listContextParams must be JSON-compatible');
      }
      return nestedValue;
    });
  } catch {
    return undefined;
  }
}

/** Preserves zero-virtual's identity contract when context content is unchanged. */
function useStableListContext<TListContext>(value: TListContext): TListContext {
  const stableRef = useRef<{
    serialized: string;
    value: TListContext;
  } | null>(null);
  const serialized = serializeListContext(value);

  if (serialized === undefined) {
    stableRef.current = null;
    return value;
  }
  if (!stableRef.current || stableRef.current.serialized !== serialized) {
    stableRef.current = { serialized, value };
  }
  return stableRef.current.value;
}

function useListHistoryState<TStartRow>(key: string) {
  const [savedState, onScrollStateChange] = usePolityHistoryScrollState<TStartRow>(key);
  const scrollState = useMemo(() => {
    // Restoring the top should load the first page even when its rows have changed.
    if (
      savedState?.scrollTop === 0 &&
      savedState.hasReachedStart &&
      savedState.anchor.kind === 'forward' &&
      savedState.anchor.startRow !== undefined
    ) {
      return { ...savedState, anchor: { kind: 'forward' as const, index: 0 } };
    }

    return savedState;
  }, [savedState]);
  return [scrollState, onScrollStateChange] as const;
}

/** Shared zero-virtual boundary with browser history restoration. */
export function usePolityZeroList<TListContext, TRow, TStartRow>({
  scrollStateKey,
  ...options
}: PolityZeroListOptions<TListContext, TRow, TStartRow>): ZeroVirtualizerResult<TRow> {
  const [scrollState, onScrollStateChange] = useListHistoryState<TStartRow>(scrollStateKey);
  const listContextParams = useStableListContext(options.listContextParams);

  return useZeroVirtualizer<TListContext, TRow, TStartRow>({
    ...options,
    listContextParams,
    scrollState,
    onScrollStateChange,
  });
}

/** Window-scrolling counterpart used by document-flow feeds. */
export function usePolityZeroWindowList<TListContext, TRow, TStartRow>({
  scrollStateKey,
  ...options
}: PolityZeroListOptions<TListContext, TRow, TStartRow>): ZeroVirtualizerResult<TRow> {
  const [scrollState, onScrollStateChange] = useListHistoryState<TStartRow>(scrollStateKey);
  const listContextParams = useStableListContext(options.listContextParams);

  return useZeroWindowVirtualizer<TListContext, TRow, TStartRow>({
    ...options,
    listContextParams,
    scrollState,
    onScrollStateChange,
  });
}
