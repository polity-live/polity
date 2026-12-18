import type { RowData } from '@tanstack/react-table';
import type { ReactNode } from 'react';
import type { ColumnDef } from './DataTable';

function ActionsCell<TRow extends RowData>({
  row,
  column,
}: {
  row: { original: TRow };
  column: { columnDef: { meta?: unknown } };
}) {
  const { renderActions } = column.columnDef.meta as { renderActions: (value: TRow) => ReactNode };
  return renderActions(row.original);
}

export function actionsColumn<TRow extends RowData>(
  header: string,
  renderActions: (row: TRow) => ReactNode,
  className?: string
): ColumnDef<TRow> {
  // TanStack renders each cell function as a component. Keep its identity stable
  // as rows and the handlers in its column metadata change.
  const meta = {
    pinToEnd: true,
    headerClassName: 'text-right',
    cellClassName: 'text-right',
    className,
    renderActions,
  };
  return { id: 'actions', header, meta, cell: ActionsCell<TRow> };
}
