import { useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowUpRight } from 'lucide-react';
import { AgendaBatchEditor, AgendaBatchTiming } from '@/features/agendas/ui/AgendaBatchEditor';
import { createAgendaBatchDraft } from '@/features/agendas/logic/agendaBatchDraft';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { localizeAppError, parseAppError } from '@/features/shared/errors';
import { Button } from '@/features/shared/ui/ui/button';
import { toast } from '@/features/shared/ui/ui/sonner';
import { useAgendaActions } from '@/zero/agendas/useAgendaActions';
import { compareAgendaBatchOrder } from '@/zero/agendas/batch-schema';
import { serverConfirmed } from '@/zero/mutate-with-server-check';
import {
  getEventAgendaChanges,
  hasStartedAgendaBallot,
  isEventAgendaItemStarted,
  toEventAgendaEditRow,
  type EventAgendaEditRow,
  type EventAgendaSettingsItem,
} from '../logic/eventAgendaDraft';

interface EventAgendaSettingsProps {
  eventId: string;
  agendaItems: readonly EventAgendaSettingsItem[];
  currentAgendaItemId?: string | null;
  start?: number | null;
  end?: number | null;
  canAdd: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  canReorder: boolean;
  canManageVotes: boolean;
}

export function EventAgendaSettings({
  eventId,
  agendaItems,
  currentAgendaItemId,
  start,
  end,
  canAdd,
  canUpdate,
  canDelete,
  canReorder,
  canManageVotes,
}: EventAgendaSettingsProps) {
  const { t } = useTranslation();
  const { saveAgendaBatch } = useAgendaActions();
  const [draft, setDraft] = useState<{
    baseline: EventAgendaSettingsItem[];
    rows: EventAgendaEditRow[];
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{ message: string; stale: boolean }>();
  const liveItems = useMemo(() => [...agendaItems].sort(compareAgendaBatchOrder), [agendaItems]);
  const liveById = useMemo(() => new Map(liveItems.map(row => [row.id, row])), [liveItems]);
  const changes = draft && getEventAgendaChanges(eventId, draft.baseline, draft.rows);
  const activeDraft = changes ? draft : null;
  const rows = activeDraft?.rows ?? liveItems.map(toEventAgendaEditRow);
  const removedCount = activeDraft
    ? activeDraft.baseline.length - rows.filter(row => 'source' in row).length
    : 0;

  const setRows = (next: EventAgendaEditRow[]) => {
    setDraft({ baseline: activeDraft?.baseline ?? liveItems, rows: next });
    if (!error?.stale) setError(undefined);
  };

  const discard = () => {
    setDraft(null);
    setError(undefined);
  };

  const save = async () => {
    if (saving || error?.stale || !changes?.success) return;
    setSaving(true);
    setError(undefined);
    try {
      await serverConfirmed(saveAgendaBatch(changes.data));
      setDraft(null);
      toast.success(t('features.events.agendaBatch.saved'));
    } catch (reason) {
      setError({
        message: localizeAppError(reason),
        stale: parseAppError(reason)?.code === 'event_agenda_changed',
      });
    } finally {
      setSaving(false);
    }
  };

  const canMove = (from: number, to: number) =>
    rows.slice(Math.min(from, to), Math.max(from, to) + 1).every(row => {
      if (!('source' in row)) return true;
      return (
        canReorder &&
        !isEventAgendaItemStarted(liveById.get(row.id) ?? row.source, currentAgendaItemId)
      );
    });

  return (
    <div className="space-y-5">
      <AgendaBatchEditor
        rows={rows}
        onChange={setRows}
        onAdd={canAdd ? () => setRows([...rows, createAgendaBatchDraft()]) : undefined}
        canMove={canMove}
        disabled={saving}
        showEmpty
        getRowOptions={row => {
          if (!('source' in row)) return { canSelectVotingType: canManageVotes };
          const item = liveById.get(row.id) ?? row.source;
          const hasBallot =
            row.type === 'vote' ||
            row.type === 'election' ||
            Boolean(item.election?.length || item.votes?.length);
          return {
            fixedType: true,
            readOnly: !canUpdate,
            keepRow:
              !canDelete ||
              isEventAgendaItemStarted(item, currentAgendaItemId) ||
              hasStartedAgendaBallot(item) ||
              (hasBallot && !canManageVotes),
            allowEmptyTitle: row.title === (row.source.title ?? ''),
            detailLink: (
              <Button
                asChild
                size="icon"
                variant="ghost"
                data-action-id="events.agenda-settings.open.item"
              >
                <Link
                  data-action-id="events.agenda-settings.open.item"
                  to="/event/$id/agenda/$agendaItemId"
                  params={{ id: eventId, agendaItemId: row.id }}
                  aria-label={t('features.events.agendaBatch.openItem', { title: row.title })}
                >
                  <ArrowUpRight />
                </Link>
              </Button>
            ),
          };
        }}
      >
        <AgendaBatchTiming rows={rows} schedule={{ start, end }} fullAgenda />
      </AgendaBatchEditor>
      {removedCount > 0 && (
        <p role="status" className="text-muted-foreground text-sm">
          {t('features.events.agendaBatch.deleteCount', { count: removedCount })}
        </p>
      )}
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error.message}
        </p>
      )}
      {(canAdd || canUpdate || canDelete || canReorder) && (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            data-action-id="events.agenda-settings.save.changes"
            onClick={save}
            disabled={saving || error?.stale || !changes?.success}
          >
            {t(
              saving ? 'features.events.editPage.saving' : 'features.events.agendaBatch.saveChanges'
            )}
          </Button>
          {(changes || error?.stale) && (
            <Button
              type="button"
              variant="outline"
              data-action-id="events.agenda-settings.discard.changes"
              data-action-kind="interaction"
              disabled={saving}
              onClick={discard}
            >
              {t(
                error?.stale
                  ? 'features.events.agendaBatch.reload'
                  : 'features.events.agendaBatch.discard'
              )}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
