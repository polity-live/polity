import {
  startTransition,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { translate as translateText } from '@/features/shared/hooks/use-translation';
import { usePolityHistoryScrollState, usePolityZeroGrid } from '@/features/shared/virtualization';
import { queries } from '@/zero/queries';
import { searchDocumentPageArgs } from '@/zero/shared/search-query-helpers';
import { SEARCH_GRID_PAGE_SIZE } from '@/zero/preloads/search-context';
import { observeRouteReadiness } from '@/zero/observed-query';

import type {
  SearchDocument,
  SearchListContext,
  SearchStart,
} from '../types/search-document.types';
import {
  SEARCH_CARD_HEIGHT,
  SEARCH_GRID_GAP,
  type VirtualSearchGridCell,
} from '../ui/VirtualSearchGridView';
import { useStableSearchListContext } from './useStableSearchListContext';

export function getSearchGridLanes(width: number) {
  if (width >= 1440) return 4;
  if (width >= 1040) return 3;
  if (width >= 700) return 2;
  return 1;
}

function toStartRow(document: SearchDocument): SearchStart {
  return {
    id: document.id,
    created_at: document.created_at,
    engagement_score: document.engagement_score,
    trending_score: document.trending_score,
  };
}

function getRowKey(document: SearchDocument) {
  return document.id;
}

// Retain measured geometry only, never rows or authorization state. A resized
// browser starts without a cached width; ResizeObserver remains authoritative.
const measuredWidths = new Map<string, number>();
function viewportKey(compact: boolean) {
  return typeof window === 'undefined'
    ? ''
    : `${compact}:${window.innerWidth}:${window.innerHeight}`;
}

interface UseVirtualSearchGridControllerOptions {
  compact?: boolean;
  context: SearchListContext;
  permalinkID?: string | null;
  onTotalChange?: (total: number | null) => void;
}

export function useVirtualSearchGridController({
  compact = false,
  context,
  permalinkID,
  onTotalChange,
}: UseVirtualSearchGridControllerOptions) {
  const parentRef = useRef<HTMLDivElement>(null);
  const geometryKey = viewportKey(compact);
  const [width, setWidth] = useState(() => measuredWidths.get(geometryKey) ?? 0);
  const [hasNewResults, setHasNewResults] = useState(false);
  const [initialWindowPainted, setInitialWindowPainted] = useState(false);
  const isAwayFromTopRef = useRef(false);
  const previousHeadKeyRef = useRef<string | null>(null);
  const [scrollState, setScrollState] = usePolityHistoryScrollState<SearchStart>(
    compact ? 'search-compact' : 'search-grid'
  );

  useEffect(() => {
    const element = parentRef.current;
    if (!element) return;

    const resizeObserver = new ResizeObserver(entries => {
      const entry = entries[0];
      if (!entry) return;
      // Keep a bounded cache for the recent layout sizes. Reusing the measured
      // width avoids a zero-width render and a second lane/query rebuild on return.
      if (measuredWidths.size >= 8) measuredWidths.clear();
      measuredWidths.set(viewportKey(compact), entry.contentRect.width);
      startTransition(() => setWidth(entry.contentRect.width));
    });

    resizeObserver.observe(element);

    return () => resizeObserver.disconnect();
  }, [compact]);

  useEffect(() => {
    const element = parentRef.current;
    const scrollWindow = element?.ownerDocument.defaultView;
    if (!element || !scrollWindow) return;

    let animationFrame: number | null = null;
    const updateScrollPosition = () => {
      animationFrame = null;
      const nextIsAwayFromTop = element.scrollTop > SEARCH_CARD_HEIGHT;
      if (isAwayFromTopRef.current === nextIsAwayFromTop) return;

      isAwayFromTopRef.current = nextIsAwayFromTop;
      if (!nextIsAwayFromTop) {
        setHasNewResults(false);
      }
    };
    const handleScroll = () => {
      if (animationFrame !== null) return;
      animationFrame = scrollWindow.requestAnimationFrame(updateScrollPosition);
    };

    updateScrollPosition();
    element.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      element.removeEventListener('scroll', handleScroll);
      if (animationFrame !== null) {
        scrollWindow.cancelAnimationFrame(animationFrame);
      }
    };
  }, []);

  const lanes = compact ? 1 : getSearchGridLanes(width);
  const rowHeight = compact ? 84 : SEARCH_CARD_HEIGHT;
  // The multi-lane virtualizer already includes the adjacent row. Extra rows
  // mount full interactive cards outside the viewport during navigation.
  const overscan = lanes > 1 ? 0 : compact ? 2 : 1;
  const columnWidth = Math.max(0, (width - SEARCH_GRID_GAP * (lanes - 1)) / lanes);

  const listContextParams = useStableSearchListContext(context);

  const getPageQuery = useCallback(
    ({
      limit,
      start,
      dir,
      settled,
    }: {
      limit: number;
      start: SearchStart | null;
      dir: 'forward' | 'backward';
      settled: boolean;
    }) => {
      const ttl = settled ? ('5m' as const) : ('none' as const);

      return {
        query: queries.search.searchDocumentPage(
          searchDocumentPageArgs(listContextParams, { limit, start, dir })
        ) as any,
        options: { ttl },
      };
    },
    [listContextParams]
  );

  const getSingleQuery = useCallback(({ id, settled }: { id: string; settled: boolean }) => {
    const ttl = settled ? ('5m' as const) : ('none' as const);

    return {
      query: queries.search.searchDocumentById({ id }) as any,
      options: { ttl },
    };
  }, []);

  const { virtualizer, rowAt, complete, rowsEmpty, total } = usePolityZeroGrid<SearchDocument>({
    listContextParams,
    getScrollElement: useCallback(() => parentRef.current, []),
    estimateSize: useCallback(() => rowHeight + SEARCH_GRID_GAP, [rowHeight]),
    overscan,
    minPageSize: SEARCH_GRID_PAGE_SIZE,
    maxPageSize: SEARCH_GRID_PAGE_SIZE,
    useFlushSync: false,
    lanes,
    getPageQuery,
    getSingleQuery,
    getRowKey,
    toStartRow,
    permalinkID,
    scrollState,
    onScrollStateChange: setScrollState,
    settleTime: 750,
  });

  const layoutInitialized = useRef(false);
  const layoutAnchor = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (layoutInitialized.current) {
      virtualizer.measure();
      if (layoutAnchor.current !== null)
        virtualizer.scrollToIndex(layoutAnchor.current, { align: 'start' });
    }
    layoutInitialized.current = true;
    return () => {
      // The virtualizer observes the live offset. Reading the outgoing DOM here
      // would force layout while React is replacing the route or grid geometry.
      const offset = virtualizer.scrollOffset ?? 0;
      layoutAnchor.current =
        virtualizer.getVirtualItems().find(item => item.end > offset)?.index ?? null;
    };
  }, [compact, lanes]);

  const virtualItems = virtualizer.getVirtualItems();
  const headKey = rowAt(0)?.id ?? null;
  const viewportHeight = virtualizer.scrollRect?.height ?? 0;
  const canPaintInitialWindow =
    !initialWindowPainted && !compact && lanes > 1 && viewportHeight > 0;
  const visibleResultReady = headKey !== null;

  useEffect(() => {
    if (!canPaintInitialWindow || !visibleResultReady) return;
    const scrollWindow = parentRef.current?.ownerDocument.defaultView;
    if (!scrollWindow) return;

    // Let the visible cards paint before mounting the adjacent row.
    let frame = scrollWindow.requestAnimationFrame(() => {
      frame = scrollWindow.requestAnimationFrame(() => {
        startTransition(() => setInitialWindowPainted(true));
      });
    });
    return () => scrollWindow.cancelAnimationFrame(frame);
  }, [canPaintInitialWindow, visibleResultReady]);

  useEffect(() => {
    onTotalChange?.(total ?? null);
  }, [listContextParams, onTotalChange, total]);

  useEffect(() => {
    if (!headKey) return;

    if (
      previousHeadKeyRef.current &&
      previousHeadKeyRef.current !== headKey &&
      isAwayFromTopRef.current
    ) {
      setHasNewResults(true);
    }

    previousHeadKeyRef.current = headKey;
  }, [headKey]);

  const jumpToTop = useCallback(() => {
    isAwayFromTopRef.current = false;
    virtualizer.scrollToIndex(0, { align: 'start' });
    setHasNewResults(false);
  }, [virtualizer]);

  const limitInitialWindow = canPaintInitialWindow && (virtualizer.scrollOffset ?? 0) === 0;
  const cells = useMemo<VirtualSearchGridCell[]>(() => {
    const visibleItems = limitInitialWindow
      ? virtualItems.filter(item => item.start < viewportHeight)
      : virtualItems;
    return visibleItems.map(virtualItem => ({
      key: virtualItem.key,
      index: virtualItem.index,
      top: virtualItem.start,
      left: (virtualItem.lane ?? 0) * (columnWidth + SEARCH_GRID_GAP),
      width: columnWidth,
      document: rowAt(virtualItem.index),
    }));
  }, [columnWidth, limitInitialWindow, rowAt, viewportHeight, virtualItems]);
  observeRouteReadiness('search.searchDocumentPage', complete);
  return {
    compact,
    rowHeight,
    parentRef,
    cells,
    totalHeight: virtualizer.getTotalSize(),
    showNewResults: hasNewResults,
    rowsEmpty,
    isComplete: complete,
    newResultsLabel: translateText('generated.inline.1109_neue_ergebnisse_6eeff1f6'),
    emptyLabel: translateText('generated.inline.1110_keine_ergebnisse_2c33e7bb'),
    onJumpToTop: jumpToTop,
  };
}

export type VirtualSearchGridController = ReturnType<typeof useVirtualSearchGridController>;
