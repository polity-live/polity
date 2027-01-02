import * as React from 'react';

import { cn } from '@/features/shared/utils/utils.ts';

interface TableProps extends React.HTMLAttributes<HTMLTableElement> {
  containedInScrollViewport?: boolean;
}

interface TableScrollViewportProps extends React.ComponentPropsWithoutRef<'div'> {
  scrollRef?: React.RefObject<HTMLDivElement | null>;
}

export function TableScrollViewport({
  scrollRef,
  className,
  'aria-label': label,
  ...props
}: TableScrollViewportProps) {
  const internalRef = React.useRef<HTMLDivElement>(null);
  const viewportRef = scrollRef ?? internalRef;
  const [horizontalOverflow, setHorizontalOverflow] = React.useState(false);
  const [verticalOverflow, setVerticalOverflow] = React.useState(false);
  const scrollable = horizontalOverflow || verticalOverflow;

  React.useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const table = viewport?.firstElementChild;
    if (!viewport || !(table instanceof HTMLTableElement)) return;

    const measure = () => {
      setHorizontalOverflow(viewport.scrollWidth > viewport.clientWidth);
      // Only clipped rows need a vertical tab stop. A decoration or animation
      // can extend the scroll area without changing the table's layout height.
      setVerticalOverflow(table.offsetHeight > viewport.clientHeight);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    observer.observe(table);
    return () => observer.disconnect();
  }, [viewportRef]);

  const scrollLabel = scrollable ? label : undefined;
  return (
    <div
      {...props}
      ref={viewportRef}
      tabIndex={scrollable ? 0 : undefined}
      data-swipe-lock={horizontalOverflow || undefined}
      role={scrollLabel ? 'region' : undefined}
      aria-label={scrollLabel}
      className={cn(
        'focus-visible:inset-ring-ring overflow-auto focus-visible:inset-ring-2',
        className
      )}
    />
  );
}

const Table = React.forwardRef<HTMLTableElement, TableProps>(
  ({ className, containedInScrollViewport, ...props }, ref) => {
    const table = (
      <table
        data-slot="data-table"
        ref={ref}
        className={cn('w-full caption-bottom text-sm', className)}
        {...props}
      />
    );
    return containedInScrollViewport ? (
      table
    ) : (
      <TableScrollViewport aria-label={props['aria-label']} className="relative w-full">
        {table}
      </TableScrollViewport>
    );
  }
);
Table.displayName = 'Table';

const TableHeader = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <thead ref={ref} className={cn('[&_tr]:border-b', className)} {...props} />
));
TableHeader.displayName = 'TableHeader';

const TableBody = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <tbody ref={ref} className={cn('[&_tr:last-child]:border-0', className)} {...props} />
));
TableBody.displayName = 'TableBody';

const TableFooter = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <tfoot
    ref={ref}
    className={cn('border-t bg-[var(--surface)] font-medium [&>tr]:last:border-b-0', className)}
    {...props}
  />
));
TableFooter.displayName = 'TableFooter';

const TableRow = React.forwardRef<HTMLTableRowElement, React.HTMLAttributes<HTMLTableRowElement>>(
  ({ className, ...props }, ref) => (
    <tr
      ref={ref}
      className={cn(
        'group/table-row border-b transition-colors duration-[var(--motion-duration-base)] hover:bg-[var(--surface)] data-[state=selected]:bg-[var(--surface-muted)]',
        className
      )}
      {...props}
    />
  )
);
TableRow.displayName = 'TableRow';

const TableHead = React.forwardRef<
  HTMLTableCellElement,
  React.ThHTMLAttributes<HTMLTableCellElement>
>(({ className, ...props }, ref) => (
  <th
    ref={ref}
    className={cn(
      'text-muted-foreground h-12 bg-[var(--surface)] px-4 text-left align-middle text-xs font-semibold tracking-wide uppercase [&:has([role=checkbox])]:pr-0',
      className
    )}
    {...props}
  />
));
TableHead.displayName = 'TableHead';

const TableCell = React.forwardRef<
  HTMLTableCellElement,
  React.TdHTMLAttributes<HTMLTableCellElement>
>(({ className, ...props }, ref) => (
  <td
    ref={ref}
    className={cn('p-4 align-middle [&:has([role=checkbox])]:pr-0', className)}
    {...props}
  />
));
TableCell.displayName = 'TableCell';

const TableCaption = React.forwardRef<
  HTMLTableCaptionElement,
  React.HTMLAttributes<HTMLTableCaptionElement>
>(({ className, ...props }, ref) => (
  <caption ref={ref} className={cn('text-muted-foreground mt-4 text-sm', className)} {...props} />
));
TableCaption.displayName = 'TableCaption';

export { Table, TableHeader, TableBody, TableFooter, TableHead, TableRow, TableCell, TableCaption };
