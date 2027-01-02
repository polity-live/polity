import { useCollectionPresentation } from '@/features/shared/ui/collections/CollectionScope';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

import { rowAttributes } from '@rocicorp/zero-virtual/react';
import { ZeroVirtualSpacer } from './ZeroVirtualSpacer';
import { usePolityZeroWindowList } from './usePolityZeroList';
import { usePolityZeroGrid } from './usePolityZeroGrid';
import { usePolityHistoryScrollState } from './usePolityHistoryScrollState';

interface PageOptions<TStart> {
  limit: number;
  start: TStart | null;
  dir: 'forward' | 'backward';
  settled: boolean;
}

export interface PolityZeroGridViewProps<TRow, TStart, TContext> {
  context: TContext;
  layoutKey?: string;
  historyKey: string;
  estimateSize: number;
  gap?: number;
  overscan?: number;
  getLanes: (width: number) => number;
  getRowKey: (row: TRow) => string;
  toStartRow: (row: TRow) => TStart;
  getPageQuery: (options: PageOptions<TStart>) => unknown;
  getSingleQuery: (options: { id: string; settled: boolean }) => unknown;
  renderRow: (row: TRow, index: number) => ReactNode;
  renderSkeleton: (index: number) => ReactNode;
  renderEmpty: () => ReactNode;
  permalinkID?: string | null;
  viewportClassName?: string;
  windowScroll?: boolean;
}

/** Responsive, measured, cursor-paged grid using the shared Polity runtime. */
export function PolityZeroGridView<TRow, TStart, TContext>(
  props: PolityZeroGridViewProps<TRow, TStart, TContext>
) {
  return props.windowScroll ? <WindowGrid {...props} /> : <ContainedGrid {...props} />;
}

function WindowGrid<TRow, TStart, TContext>({
  context,
  layoutKey,
  historyKey,
  estimateSize,
  gap = 16,
  overscan = 8,
  getLanes,
  getRowKey,
  toStartRow,
  getPageQuery,
  getSingleQuery,
  renderRow,
  renderSkeleton,
  renderEmpty,
  permalinkID,
}: PolityZeroGridViewProps<TRow, TStart, TContext>) {
  const collection = useCollectionPresentation();
  const compact = (layoutKey ?? collection?.view) === 'compact';
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new ResizeObserver(() => setWidth(node.clientWidth));
    observer.observe(node);
    setWidth(node.clientWidth);
    return () => observer.disconnect();
  }, []);
  const lanes = compact ? 1 : getLanes(width);
  const list = usePolityZeroWindowList<TContext, TRow, TStart>({
    listContextParams: context,
    scrollStateKey: historyKey + ':' + (compact ? 'compact' : 'cards'),
    getScrollElement: useCallback(() => ref.current, []),
    estimateSize: useCallback(
      () => (compact ? 76 : estimateSize) + gap,
      [compact, estimateSize, gap]
    ),
    lanes,
    overscan,
    getPageQuery: getPageQuery as never,
    getSingleQuery: getSingleQuery as never,
    getRowKey,
    toStartRow,
    permalinkID: permalinkID ?? undefined,
  });
  return (
    <div
      ref={ref}
      className="grid [&>[data-zero-virtual-spacer]]:col-span-full"
      style={{ gridTemplateColumns: 'repeat(' + lanes + ', minmax(0,1fr))', gap }}
    >
      {list.rowsEmpty ? (
        <div className="col-span-full">{renderEmpty()}</div>
      ) : (
        <>
          <ZeroVirtualSpacer position="before" size={list.spaceBefore} />
          {list.items.map(item => (
            <div
              key={item.key}
              {...rowAttributes(item.index, item.key)}
              style={{ gridColumn: (item.lane ?? 0) + 1 }}
            >
              {item.row ? renderRow(item.row, item.index) : renderSkeleton(item.index)}
            </div>
          ))}
          <ZeroVirtualSpacer position="after" size={list.spaceAfter} />
        </>
      )}
    </div>
  );
}

function ContainedGrid<TRow, TStart, TContext>({
  context,
  layoutKey,
  historyKey,
  estimateSize,
  gap = 16,
  overscan = 8,
  getLanes,
  getRowKey,
  toStartRow,
  getPageQuery,
  getSingleQuery,
  renderRow,
  renderSkeleton,
  renderEmpty,
  permalinkID,
  viewportClassName = 'h-[calc(100dvh-16rem)] min-h-80 overflow-auto',
}: PolityZeroGridViewProps<TRow, TStart, TContext>) {
  const collection = useCollectionPresentation();
  const compact = (layoutKey ?? collection?.view) === 'compact';
  const layout = compact ? 'compact' : 'cards';
  const anchor = useRef<number | null>(null);
  const parentRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [scrollState, onScrollStateChange] = usePolityHistoryScrollState<TStart>(
    layoutKey || collection ? `${historyKey}:${layout}` : historyKey
  );

  const lanes = compact ? 1 : getLanes(width);
  const columnWidth = Math.max(0, (width - gap * (lanes - 1)) / lanes);
  const result = usePolityZeroGrid<TRow>({
    listContextParams: context,
    getScrollElement: useCallback(() => parentRef.current, []),
    estimateSize: useCallback(
      () => (compact ? 76 : estimateSize) + gap,
      [compact, estimateSize, gap]
    ),
    overscan,
    lanes,
    getPageQuery,
    getSingleQuery,
    getRowKey,
    toStartRow,
    permalinkID,
    scrollState,
    onScrollStateChange,
    settleTime: 750,
  });

  useEffect(() => {
    const element = parentRef.current;
    if (!element) return;
    const observer = new ResizeObserver(entries => setWidth(entries[0]?.contentRect.width ?? 0));
    observer.observe(element);
    setWidth(element.clientWidth);
    return () => observer.disconnect();
  }, [result.rowsEmpty]);

  const layoutInitialized = useRef(false);
  useLayoutEffect(() => {
    if (layoutInitialized.current) result.virtualizer.measure();
    layoutInitialized.current = true;
    if (anchor.current !== null)
      result.virtualizer.scrollToIndex(anchor.current, { align: 'start' });
    return () => {
      // The virtualizer observes the scroll position; reading the outgoing DOM
      // here can force layout while React is removing or rearranging the grid.
      const offset = result.virtualizer.scrollOffset ?? 0;
      anchor.current =
        result.virtualizer.getVirtualItems().find(item => item.end > offset)?.index ?? null;
    };
  }, [layout, lanes]);

  if (result.rowsEmpty) return renderEmpty();

  return (
    <div ref={parentRef} className={viewportClassName}>
      <div className="relative w-full" style={{ height: result.virtualizer.getTotalSize() }}>
        {result.virtualizer.getVirtualItems().map(item => {
          const row = result.rowAt(item.index);
          return (
            <div
              key={item.key}
              data-index={item.index}
              ref={result.virtualizer.measureElement}
              className="absolute top-0 left-0 pb-4"
              style={{
                width: columnWidth,
                transform: `translate(${(item.lane ?? 0) * (columnWidth + gap)}px, ${item.start}px)`,
              }}
            >
              {row ? (
                renderRow(row, item.index)
              ) : compact ? (
                <div className="bg-muted h-16 w-full animate-pulse rounded" />
              ) : (
                renderSkeleton(item.index)
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
