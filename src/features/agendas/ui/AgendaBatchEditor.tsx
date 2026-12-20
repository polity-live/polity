import { useState, type DragEvent, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, GripVertical, Plus, Trash2 } from 'lucide-react';
import {
  FormControlSelect,
  FormControlSelectContent,
  FormControlSelectItem,
  FormControlSelectTrigger,
  FormControlSelectValue,
} from '@/features/shared/ui/form/FormControls';
import { Button } from '@/features/shared/ui/ui/button';
import { Input } from '@/features/shared/ui/ui/input';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { agendaBatchDurationSchema, agendaBatchItemTypeSchema } from '@/zero/agendas/batch-schema';
import {
  getAgendaBatchTiming,
  moveAgendaBatchRow,
  type AgendaEditFields,
  type AgendaBatchSchedule,
  type AgendaTimingRow,
} from '../logic/agendaBatchDraft';

const copy = 'features.events.agendaBatch';

interface AgendaBatchEditorProps<Row extends AgendaEditFields> {
  rows: Row[];
  onChange: (rows: Row[]) => void;
  onAdd?: () => void;
  getRowOptions?: (row: Row) => {
    fixedType?: boolean;
    canSelectVotingType?: boolean;
    readOnly?: boolean;
    keepRow?: boolean;
    allowEmptyTitle?: boolean;
    detailLink?: ReactNode;
  };
  canMove?: (from: number, to: number) => boolean;
  disabled?: boolean;
  showEmpty?: boolean;
  focusFirstTitle?: boolean;
  children?: ReactNode;
}

export function AgendaBatchTiming({
  rows,
  schedule,
  fullAgenda = false,
}: {
  rows: readonly AgendaTimingRow[];
  schedule: AgendaBatchSchedule;
  fullAgenda?: boolean;
}) {
  const { t, language } = useTranslation();
  const timing = getAgendaBatchTiming(rows, schedule);
  if (!rows.length || !timing || (!fullAgenda && rows.some(row => !row.title.trim()))) return null;

  return (
    <div className="space-y-1 text-sm" role="status">
      <p className="text-muted-foreground">
        {t(fullAgenda ? `${copy}.agendaDuration` : `${copy}.totalDuration`, {
          minutes: timing.minutes,
        })}
      </p>
      {timing.extendedEnd && (
        <p className="text-foreground font-medium">
          {t(`${copy}.endExtension`, {
            end: new Intl.DateTimeFormat(language, {
              dateStyle: 'medium',
              timeStyle: 'short',
            }).format(timing.extendedEnd),
          })}
        </p>
      )}
    </div>
  );
}

export function AgendaBatchEditor<Row extends AgendaEditFields>({
  rows,
  onChange,
  onAdd,
  getRowOptions,
  canMove,
  disabled,
  showEmpty,
  focusFirstTitle,
  children,
}: AgendaBatchEditorProps<Row>) {
  const { t } = useTranslation();
  const [draggedId, setDraggedId] = useState<string>();
  const [dropTarget, setDropTarget] = useState<{ id: string; side: 'before' | 'after' }>();

  const updateRow = (id: string, patch: Partial<AgendaEditFields>) => {
    onChange(rows.map(row => (row.id === id ? { ...row, ...patch } : row)));
  };

  const resetDrag = () => {
    setDraggedId(undefined);
    setDropTarget(undefined);
  };

  const getDropSide = (event: DragEvent<HTMLTableRowElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    return event.clientY < bounds.top + bounds.height / 2 ? 'before' : 'after';
  };

  const canMoveRow = (from: number, to: number) =>
    !disabled &&
    from >= 0 &&
    to >= 0 &&
    to < rows.length &&
    from !== to &&
    (canMove?.(from, to) ?? true);

  const getDropPositions = (index: number, side: 'before' | 'after') => {
    const from = rows.findIndex(row => row.id === draggedId);
    const insertion = index + Number(side === 'after');
    return { from, to: insertion - Number(from < insertion) };
  };

  const dropRow = (event: DragEvent<HTMLTableRowElement>, index: number) => {
    if (!draggedId) return;
    event.preventDefault();
    const { from, to } = getDropPositions(index, getDropSide(event));
    if (canMoveRow(from, to)) onChange(moveAgendaBatchRow(rows, from, to));
    resetDrag();
  };

  return (
    <div
      className="min-w-0 space-y-4"
      onKeyDown={event => {
        if (event.key === 'Enter' && event.target instanceof HTMLInputElement)
          event.preventDefault();
      }}
    >
      {(rows.length > 0 || showEmpty) && (
        <table className="block w-full text-sm sm:table" aria-label={t(`${copy}.title`)}>
          <thead className="hidden text-left sm:table-header-group">
            <tr>
              <th scope="col" />
              <th scope="col" className="px-1 pb-1">
                {t(`${copy}.type`)}
              </th>
              <th scope="col" className="px-1 pb-1">
                {t(`${copy}.heading`)}
              </th>
              <th scope="col" className="px-1 pb-1">
                {t(`${copy}.duration`)}
              </th>
              <th scope="col" />
            </tr>
          </thead>
          <tbody className="block space-y-2 sm:table-row-group sm:space-y-0">
            {!rows.length && (
              <tr>
                <td colSpan={5} className="text-muted-foreground px-1 py-3">
                  {t(`${copy}.empty`)}
                </td>
              </tr>
            )}
            {rows.map((row, index) => {
              const position = index + 1;
              const options = getRowOptions?.(row);
              const headingMissing = !options?.allowEmptyTitle && !row.title.trim();
              const invalidDuration = !agendaBatchDurationSchema.safeParse(Number(row.duration))
                .success;
              const moveUp = canMoveRow(index, index - 1);
              const moveDown = canMoveRow(index, index + 1);
              return (
                <tr
                  key={row.id}
                  data-drop-side={dropTarget?.id === row.id ? dropTarget.side : undefined}
                  className="grid grid-cols-[auto_1fr_auto] items-start gap-1 rounded-md border p-2 align-top data-[drop-side=after]:shadow-[inset_0_-2px_var(--primary)] data-[drop-side=before]:shadow-[inset_0_2px_var(--primary)] sm:table-row sm:rounded-none sm:border-0 sm:p-0"
                  onDragOver={event => {
                    if (disabled || !draggedId) return;
                    const side = getDropSide(event);
                    const { from, to } = getDropPositions(index, side);
                    if (!canMoveRow(from, to)) {
                      setDropTarget(undefined);
                      return;
                    }
                    event.preventDefault();
                    event.dataTransfer.dropEffect = 'move';
                    setDropTarget(current =>
                      current?.id === row.id && current.side === side
                        ? current
                        : { id: row.id, side }
                    );
                  }}
                  onDrop={event => dropRow(event, index)}
                >
                  <td className="py-1">
                    {(moveUp || moveDown) && (
                      <span
                        aria-hidden="true"
                        title={t(`${copy}.drag`, { position })}
                        draggable
                        onDragStart={event => {
                          event.dataTransfer.effectAllowed = 'move';
                          event.dataTransfer.setData('text/plain', row.id);
                          const tableRow = event.currentTarget.closest('tr');
                          if (tableRow) event.dataTransfer.setDragImage(tableRow, 16, 16);
                          setDraggedId(row.id);
                        }}
                        onDragEnd={resetDrag}
                        className="text-muted-foreground flex h-9 cursor-grab items-center px-1 active:cursor-grabbing"
                      >
                        <GripVertical className="size-4" />
                      </span>
                    )}
                  </td>
                  <td className="col-span-full row-start-2 px-1 py-1 sm:min-w-40">
                    <label
                      className="block text-xs sm:sr-only"
                      htmlFor={options?.fixedType ? undefined : `${row.id}-type`}
                    >
                      {t(`${copy}.type`)}
                    </label>
                    {options?.fixedType ? (
                      <div className="text-muted-foreground flex min-h-9 items-center text-sm">
                        {t(`${copy}.types.${row.type}`)}
                      </div>
                    ) : (
                      <FormControlSelect
                        data-action-id="agendas.agenda-batch.change.type"
                        value={row.type}
                        disabled={disabled}
                        onValueChange={value =>
                          updateRow(row.id, {
                            type: agendaBatchItemTypeSchema.parse(value),
                          })
                        }
                      >
                        <FormControlSelectTrigger
                          id={`${row.id}-type`}
                          data-action-id="agendas.agenda-batch.open.types"
                        >
                          <FormControlSelectValue>
                            {t(`${copy}.types.${row.type}`)}
                          </FormControlSelectValue>
                        </FormControlSelectTrigger>
                        <FormControlSelectContent>
                          {agendaBatchItemTypeSchema.options.map(type => (
                            <FormControlSelectItem
                              data-action-id="agendas.agenda-batch.select.type"
                              key={type}
                              value={type}
                              disabled={
                                options?.canSelectVotingType === false &&
                                (type === 'vote' || type === 'election')
                              }
                            >
                              {t(`${copy}.types.${type}`)}
                            </FormControlSelectItem>
                          ))}
                        </FormControlSelectContent>
                      </FormControlSelect>
                    )}
                  </td>
                  <td className="col-span-2 row-start-3 min-w-0 px-1 py-1 sm:w-full">
                    <label className="block text-xs sm:sr-only" htmlFor={`${row.id}-title`}>
                      {t(`${copy}.heading`)}
                    </label>
                    <Input
                      id={`${row.id}-title`}
                      value={row.title}
                      autoFocus={focusFirstTitle && index === 0}
                      disabled={disabled || options?.readOnly}
                      aria-invalid={headingMissing}
                      aria-describedby={headingMissing ? `${row.id}-heading-error` : undefined}
                      onChange={event => updateRow(row.id, { title: event.target.value })}
                    />
                    {headingMissing && (
                      <p id={`${row.id}-heading-error`} className="text-destructive text-xs">
                        {t(`${copy}.headingRequired`)}
                      </p>
                    )}
                  </td>
                  <td className="col-start-3 row-start-3 px-1 py-1 sm:min-w-24">
                    <label className="block text-xs sm:sr-only" htmlFor={`${row.id}-duration`}>
                      {t(`${copy}.duration`)}
                    </label>
                    <Input
                      id={`${row.id}-duration`}
                      type="number"
                      min={1}
                      step={1}
                      value={row.duration}
                      disabled={disabled || options?.readOnly}
                      aria-invalid={invalidDuration}
                      aria-describedby={invalidDuration ? `${row.id}-duration-error` : undefined}
                      onChange={event => updateRow(row.id, { duration: event.target.value })}
                    />
                    {invalidDuration && (
                      <p id={`${row.id}-duration-error`} className="text-destructive text-xs">
                        {t(`${copy}.invalidDuration`)}
                      </p>
                    )}
                  </td>
                  <td className="col-start-3 row-start-1 py-1">
                    <div className="flex">
                      {options?.detailLink}
                      <Button
                        type="button"
                        data-action-id="agendas.agenda-batch.move.up"
                        data-action-kind="interaction"
                        size="icon"
                        variant="ghost"
                        disabled={!moveUp}
                        aria-label={t(`${copy}.moveUp`, { position })}
                        onClick={() => onChange(moveAgendaBatchRow(rows, index, index - 1))}
                      >
                        <ArrowUp />
                      </Button>
                      <Button
                        type="button"
                        data-action-id="agendas.agenda-batch.move.down"
                        data-action-kind="interaction"
                        size="icon"
                        variant="ghost"
                        disabled={!moveDown}
                        aria-label={t(`${copy}.moveDown`, { position })}
                        onClick={() => onChange(moveAgendaBatchRow(rows, index, index + 1))}
                      >
                        <ArrowDown />
                      </Button>
                      <Button
                        type="button"
                        data-action-id="agendas.agenda-batch.remove.row"
                        data-action-kind="interaction"
                        size="icon"
                        variant="ghost"
                        disabled={disabled || options?.keepRow}
                        aria-label={t(`${copy}.remove`, { position })}
                        onClick={() => onChange(rows.filter(entry => entry.id !== row.id))}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {onAdd && (
        <Button
          type="button"
          data-action-id="agendas.agenda-batch.add.row"
          data-action-kind="interaction"
          variant="outline"
          disabled={disabled}
          onClick={onAdd}
        >
          <Plus />
          {t(`${copy}.addRow`)}
        </Button>
      )}
      {children}
    </div>
  );
}
