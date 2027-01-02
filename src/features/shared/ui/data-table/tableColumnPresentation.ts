import { cn } from '@/features/shared/utils/utils';

interface DataTableColumnMeta {
  className?: string;
  headerClassName?: string;
  cellClassName?: string;
  pinToEnd?: boolean;
  sortDirection?: 'asc' | 'desc';
}

/** Use the same column identity in normal and windowed tables. A compact
 * layout can move a plain heading alongside its value without a second tree. */
export function getTableHeaderProps(column: { id: string; columnDef: { meta?: unknown } }) {
  const { sortDirection } = (column.columnDef.meta ?? {}) as DataTableColumnMeta;
  return {
    'data-column': column.id,
    'aria-sort':
      sortDirection === 'asc'
        ? ('ascending' as const)
        : sortDirection === 'desc'
          ? ('descending' as const)
          : undefined,
    className: getColumnClassName(column.columnDef, 'header'),
  };
}

export function getTableCellProps(column: {
  id: string;
  columnDef: { meta?: unknown; header?: unknown };
}) {
  const { header } = column.columnDef;
  return {
    'data-column': column.id,
    'data-cell-label': typeof header === 'string' ? header : undefined,
    className: getColumnClassName(column.columnDef, 'cell'),
  };
}

export function getColumnClassName(columnDef: { meta?: unknown }, part: 'header' | 'cell') {
  const meta = columnDef.meta as DataTableColumnMeta | undefined;

  return cn(
    meta?.className,
    meta?.pinToEnd &&
      'sticky right-0 z-[1] w-px max-md:shadow-[-1px_0_var(--ui-hairline),-9px_0_10px_-9px_var(--ui-hairline)]',
    meta?.pinToEnd && part === 'header' && 'z-[2]',
    meta?.pinToEnd &&
      part === 'cell' &&
      'bg-card group-hover/table-row:bg-[var(--surface)] group-data-[state=selected]/table-row:bg-[var(--surface-muted)]',
    part === 'header' ? meta?.headerClassName : meta?.cellClassName
  );
}
