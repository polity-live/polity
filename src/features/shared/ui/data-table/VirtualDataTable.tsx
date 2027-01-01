import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  type CSSProperties,
  type ReactNode,
  type Ref,
  type RefObject,
} from 'react';
import { flexRender, useTable, type RowData } from '@tanstack/react-table';
import { useElementScrollRestoration } from '@tanstack/react-router';
import { rowAttributes } from '@rocicorp/zero-virtual/react';

import { usePolityLocalVirtualizer, usePolityZeroList } from '@/features/shared/virtualization';
import { Skeleton } from '@/features/shared/ui/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableScrollViewport,
} from '@/features/shared/ui/ui/table';
import { cn } from '@/features/shared/utils/utils';

import { dataTableFeatures, type DataTableColumnDef } from './dataTableFeatures';
import { getColumnClassName } from './tableColumnPresentation';

interface PageOptions<TStart> {
  limit: number;
  start: TStart | null;
  dir: 'forward' | 'backward';
  settled: boolean;
}

export interface VirtualDataTableSource<TRow extends RowData, TStart, TContext> {
  context: TContext;
  historyKey: string;
  getPageQuery: (options: PageOptions<TStart>) => unknown;
  getSingleQuery: (options: { id: string; settled: boolean }) => unknown;
  getRowKey: (row: TRow) => string;
  toStartRow: (row: TRow) => TStart;
  mapRow?: (row: TRow) => TRow;
  permalinkID?: string | null;
}

export interface VirtualDataTableProps<TRow extends RowData, TStart, TContext> {
  columns: DataTableColumnDef<TRow, any>[];
  source: VirtualDataTableSource<TRow, TStart, TContext>;
  ariaLabel?: string;
  estimateRowSize?: number;
  overscan?: number;
  emptyTitle?: ReactNode;
  className?: string;
  tableClassName?: string;
  viewportClassName?: string;
  rowTestId?: string | ((row: TRow) => string | undefined);
  getRowClassName?: (row: TRow) => string | undefined;
}

type VirtualDataTablePresentation<TRow extends RowData> = Omit<
  VirtualDataTableProps<TRow, never, never>,
  'source' | 'estimateRowSize' | 'overscan'
>;

interface TableWindow<TRow> {
  items: readonly { key: string | number; index: number; row?: TRow | null }[];
  total?: number;
  rowsEmpty: boolean;
  spaceBefore: number;
  spaceAfter: number;
}

/** Cursor-paged data table. Only visible rows plus overscan are mounted. */
export function VirtualDataTable<TRow extends RowData, TStart, TContext>({
  columns,
  source,
  estimateRowSize = 68,
  overscan = 10,
  ...presentation
}: VirtualDataTableProps<TRow, TStart, TContext>) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const list = usePolityZeroList<TContext, TRow, TStart>({
    scrollStateKey: source.historyKey,
    listContextParams: source.context,
    getScrollElement: useCallback(() => scrollRef.current, []),
    estimateSize: useCallback(() => estimateRowSize, [estimateRowSize]),
    overscan,
    getPageQuery: source.getPageQuery as never,
    getSingleQuery: source.getSingleQuery as never,
    getRowKey: source.getRowKey,
    toStartRow: source.toStartRow,
    permalinkID: source.permalinkID ?? undefined,
  });
  const items = useMemo(() => {
    const { mapRow } = source;
    return mapRow
      ? list.items.map(item => (item.row ? { ...item, row: mapRow(item.row) } : item))
      : list.items;
  }, [list.items, source]);
  return (
    <VirtualDataTableView
      {...presentation}
      columns={columns}
      list={{ ...list, items }}
      scrollRef={scrollRef}
      getRowKey={source.getRowKey}
    />
  );
}

interface LocalVirtualDataTableProps<
  TRow extends RowData,
> extends VirtualDataTablePresentation<TRow> {
  rows: readonly TRow[];
  getRowKey: (row: TRow) => string;
  scrollRestorationId: string;
  isLoading?: boolean;
}

/** Window an already loaded collection without changing its filter or sort order. */
export function LocalVirtualDataTable<TRow extends RowData>({
  rows,
  getRowKey,
  scrollRestorationId,
  isLoading = false,
  ...presentation
}: LocalVirtualDataTableProps<TRow>) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const savedScroll = useElementScrollRestoration({ id: scrollRestorationId });
  const restored = useRef(false);
  const loadingRows = isLoading && rows.length === 0;
  const count = loadingRows ? 5 : rows.length;
  const virtualizer = usePolityLocalVirtualizer({
    count,
    getScrollElement: () => scrollRef.current,
    getItemKey: index => (loadingRows ? `loading-${index}` : getRowKey(rows[index])),
    estimateSize: () => 68,
    overscan: 10,
    initialRect: { width: 640, height: 672 },
  });
  useLayoutEffect(() => {
    if (restored.current || rows.length === 0 || !savedScroll || !scrollRef.current) return;
    restored.current = true;
    // The router can restore the page before the member query supplies its rows.
    scrollRef.current.scrollLeft = savedScroll.scrollX;
    virtualizer.scrollToOffset(savedScroll.scrollY);
  }, [rows.length, savedScroll, virtualizer]);
  const visibleItems = virtualizer.getVirtualItems();
  const items = visibleItems.map(item => ({
    key: String(item.key),
    index: item.index,
    row: rows[item.index],
  }));
  const list = {
    items,
    total: loadingRows ? 0 : count,
    rowsEmpty: count === 0,
    spaceBefore: visibleItems[0]?.start ?? 0,
    spaceAfter: Math.max(0, virtualizer.getTotalSize() - (visibleItems.at(-1)?.end ?? 0)),
  };
  return (
    <VirtualDataTableView
      {...presentation}
      list={list}
      scrollRef={scrollRef}
      scrollRestorationId={scrollRestorationId}
      getRowKey={getRowKey}
      measureRow={virtualizer.measureElement}
    />
  );
}

function VirtualDataTableView<TRow extends RowData>({
  columns,
  ariaLabel,
  list,
  scrollRef,
  scrollRestorationId,
  getRowKey,
  measureRow,
  emptyTitle = 'No results',
  className,
  tableClassName,
  viewportClassName = 'max-h-[42rem]',
  rowTestId,
  getRowClassName,
}: VirtualDataTablePresentation<TRow> & {
  list: TableWindow<TRow>;
  scrollRef: RefObject<HTMLDivElement | null>;
  scrollRestorationId?: string;
  getRowKey: (row: TRow) => string;
  measureRow?: Ref<HTMLTableRowElement>;
}) {
  const visibleRows = useMemo(
    () => list.items.flatMap(item => (item.row ? [item.row] : [])),
    [list.items]
  );
  const table = useTable({
    features: dataTableFeatures,
    data: visibleRows,
    columns,
    getRowId: getRowKey,
    // The virtualizer has already chosen the rows for this viewport.
    manualPagination: true,
  });
  const rowsById = new Map(table.getRowModel().rows.map(row => [row.id, row]));

  return (
    <div
      className={cn('bg-card min-w-0 overflow-hidden rounded-md border', className)}
      data-slot="virtual-data-table"
    >
      <TableScrollViewport
        scrollRef={scrollRef}
        aria-label={ariaLabel}
        data-scroll-restoration-id={scrollRestorationId}
        className={viewportClassName}
      >
        <Table
          containedInScrollViewport
          aria-label={ariaLabel}
          className={tableClassName}
          aria-rowcount={list.total || undefined}
        >
          <TableHeader className="bg-card sticky top-0 z-10">
            {table.getHeaderGroups().map(headerGroup => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map(header => (
                  <TableHead
                    key={header.id}
                    className={getColumnClassName(header.column.columnDef, 'header')}
                  >
                    {header.isPlaceholder
                      ? null
                      : flexRender(header.column.columnDef.header, header.getContext())}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {list.spaceBefore > 0 ? (
              <TableRow aria-hidden="true">
                <TableCell
                  colSpan={columns.length}
                  className="p-0"
                  style={{ height: list.spaceBefore }}
                />
              </TableRow>
            ) : null}
            {list.rowsEmpty ? (
              <TableRow>
                <TableCell
                  colSpan={columns.length}
                  className="text-muted-foreground h-24 text-center"
                >
                  {emptyTitle}
                </TableCell>
              </TableRow>
            ) : (
              list.items.map(item => {
                if (!item.row) {
                  return (
                    <TableRow
                      key={item.key}
                      ref={measureRow}
                      data-index={measureRow ? item.index : undefined}
                      {...rowAttributes(item.index, item.key)}
                      aria-busy="true"
                    >
                      {columns.map((column, cellIndex) => (
                        <TableCell key={cellIndex} className={getColumnClassName(column, 'cell')}>
                          <Skeleton className="h-5 w-full" />
                        </TableCell>
                      ))}
                    </TableRow>
                  );
                }
                const displayRow = item.row;
                const row = rowsById.get(getRowKey(displayRow));
                if (!row) return null;
                const testId = typeof rowTestId === 'function' ? rowTestId(displayRow) : rowTestId;
                return (
                  <TableRow
                    key={item.key}
                    ref={measureRow}
                    data-index={measureRow ? item.index : undefined}
                    {...rowAttributes(item.index, item.key)}
                    aria-rowindex={item.index + 2}
                    data-testid={testId}
                    className={getRowClassName?.(displayRow)}
                    style={{ '--civic-stagger-index': item.index % 12 } as CSSProperties}
                  >
                    {row.getVisibleCells().map(cell => (
                      <TableCell
                        key={cell.id}
                        className={getColumnClassName(cell.column.columnDef, 'cell')}
                      >
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    ))}
                  </TableRow>
                );
              })
            )}
            {list.spaceAfter > 0 ? (
              <TableRow aria-hidden="true">
                <TableCell
                  colSpan={columns.length}
                  className="p-0"
                  style={{ height: list.spaceAfter }}
                />
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
      </TableScrollViewport>
    </div>
  );
}
