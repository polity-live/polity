import { useCallback, useRef } from 'react';
import { Plus } from 'lucide-react';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { Button } from '@/features/shared/ui/ui/button';
import { toast } from '@/features/shared/ui/ui/sonner';
import { compareAgendaBatchOrder } from '@/zero/agendas/batch-schema';
import type { AgendaItem } from '@/zero/schema';
import { useAgendaQuickAdd, type AppendAgendaBatch } from '../hooks/useAgendaQuickAdd';
import { AgendaBatchEditor, AgendaBatchTiming } from './AgendaBatchEditor';
import { AgendaSurface } from './AgendaUiSystem';

interface EventAgendaQuickAddProps {
  eventId: string;
  agendaItems: readonly Pick<
    AgendaItem,
    'id' | 'order_index' | 'duration' | 'completed_at' | 'end_time'
  >[];
  start?: number | null;
  end?: number | null;
  canManageVotes: boolean;
  appendAgendaBatch: AppendAgendaBatch;
}

export function EventAgendaQuickAdd({
  eventId,
  agendaItems,
  start,
  end,
  canManageVotes,
  appendAgendaBatch,
}: EventAgendaQuickAddProps) {
  const { t } = useTranslation();
  const { rows, changeRows, addRow, canSave, saving, error, save } = useAgendaQuickAdd(
    eventId,
    canManageVotes,
    appendAgendaBatch
  );
  const restoreFocus = useRef(false);
  const focusTrigger = useCallback((button: HTMLButtonElement | null) => {
    if (button && restoreFocus.current) {
      restoreFocus.current = false;
      button.focus();
    }
  }, []);

  const close = () => {
    restoreFocus.current = true;
    changeRows(null);
  };

  const saveAndClose = async () => {
    if (await save()) {
      toast.success(t('features.events.agendaBatch.saved'));
      close();
    }
  };

  if (!rows) {
    return (
      <Button
        ref={focusTrigger}
        type="button"
        variant="outline"
        data-action-id="agendas.event-agenda.quick-add.open"
        onClick={addRow}
      >
        <Plus />
        {t('features.events.agendaBatch.newItems')}
      </Button>
    );
  }

  // Zero can already show the draft items in the live query while saving.
  const draftIds = new Set(rows.map(row => row.id));
  const existingItems = agendaItems
    .filter(item => !draftIds.has(item.id))
    .sort(compareAgendaBatchOrder);

  return (
    <AgendaSurface className="space-y-4 p-4 sm:p-5">
      <AgendaBatchEditor
        rows={rows}
        onChange={changeRows}
        onAdd={addRow}
        getRowOptions={() => ({ canSelectVotingType: canManageVotes })}
        disabled={saving}
        focusFirstTitle
      >
        <AgendaBatchTiming rows={rows} schedule={{ start, end, existingItems }} />
      </AgendaBatchEditor>
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          data-action-id="agendas.event-agenda.quick-add.save"
          data-action-kind="async-action"
          onClick={saveAndClose}
          disabled={saving || !canSave}
        >
          {t(saving ? 'features.events.editPage.saving' : 'common.actions.save')}
        </Button>
        <Button
          type="button"
          variant="outline"
          data-action-id="agendas.event-agenda.quick-add.cancel"
          data-action-kind="interaction"
          disabled={saving}
          onClick={close}
        >
          {t('common.actions.cancel')}
        </Button>
      </div>
    </AgendaSurface>
  );
}
