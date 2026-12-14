import { cn } from '@/features/shared/utils/utils';

interface DataTableColumnMeta {
  className?: string;
  headerClassName?: string;
  cellClassName?: string;
  pinToEnd?: boolean;
}

export function getColumnClassName(columnDef: { meta?: unknown }, part: 'header' | 'cell') {
  const meta = columnDef.meta as DataTableColumnMeta | undefined;

  return cn(
    meta?.className,
    meta?.pinToEnd && 'sticky right-0 z-[1] w-px',
    meta?.pinToEnd && part === 'header' && 'z-[2]',
    meta?.pinToEnd &&
      part === 'cell' &&
      'bg-card group-hover/table-row:bg-[var(--surface)] group-data-[state=selected]/table-row:bg-[var(--surface-muted)]',
    part === 'header' ? meta?.headerClassName : meta?.cellClassName
  );
}
