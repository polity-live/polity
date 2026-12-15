import { useState } from 'react';
import { localizeAppError } from '@/features/shared/errors';
import { appendAgendaBatchSchema } from '@/zero/agendas/batch-schema';
import type { useAgendaActions } from '@/zero/agendas/useAgendaActions';
import { serverConfirmed } from '@/zero/mutate-with-server-check';
import { createAgendaBatchDraft, type AgendaBatchDraft } from '../logic/agendaBatchDraft';

export type AppendAgendaBatch = ReturnType<typeof useAgendaActions>['appendAgendaBatch'];

export function useAgendaQuickAdd(
  eventId: string,
  canManageVotes: boolean,
  appendAgendaBatch: AppendAgendaBatch
) {
  const [rows, setRows] = useState<AgendaBatchDraft[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const batch = rows
    ? appendAgendaBatchSchema.safeParse({
        event_id: eventId,
        items: rows.map(row => ({ ...row, duration: Number(row.duration) })),
      })
    : undefined;
  const canSave =
    batch?.success === true &&
    (canManageVotes ||
      batch.data.items.every(row => row.type !== 'vote' && row.type !== 'election'));

  const changeRows = (nextRows: AgendaBatchDraft[] | null) => {
    setRows(nextRows);
    setError(undefined);
  };

  const addRow = () => changeRows([...(rows ?? []), createAgendaBatchDraft()]);

  const save = async () => {
    if (saving || !canSave) return false;
    setSaving(true);
    setError(undefined);
    try {
      await serverConfirmed(appendAgendaBatch(batch.data));
      return true;
    } catch (reason) {
      setError(localizeAppError(reason));
      return false;
    } finally {
      setSaving(false);
    }
  };

  return { rows, changeRows, addRow, canSave, saving, error, save };
}
