import { getAgendaDisplayType } from '@/features/agendas/logic/agendaUiHelpers';
import { getAgendaRuntimeStatus } from '@/features/agendas/logic/getAgendaRuntimeStatus';
import type { AgendaBatchDraft, AgendaEditFields } from '@/features/agendas/logic/agendaBatchDraft';
import { getAgendaDurationMinutes } from '@/zero/agendas/agenda-times';
import { saveAgendaBatchSchema } from '@/zero/agendas/batch-schema';
import type { AgendaItem } from '@/zero/schema';
import { VOTE_PHASE } from '@/zero/votes/vote-workflow';

interface BallotState {
  status?: string | null;
  electorate_snapshotted_at?: number | null;
}

export type EventAgendaSettingsItem = Pick<
  AgendaItem,
  | 'id'
  | 'title'
  | 'type'
  | 'duration'
  | 'order_index'
  | 'updated_at'
  | 'status'
  | 'start_time'
  | 'end_time'
  | 'activated_at'
  | 'completed_at'
> & {
  votes?: readonly BallotState[];
  election?: readonly BallotState[];
};

export type EventAgendaEditRow =
  | AgendaBatchDraft
  | (AgendaEditFields & {
      source: EventAgendaSettingsItem;
      completed_at?: number | null;
      end_time?: number | null;
    });

export function toEventAgendaEditRow(source: EventAgendaSettingsItem): EventAgendaEditRow {
  return {
    id: source.id,
    type: getAgendaDisplayType(source.type),
    title: source.title ?? '',
    duration: String(getAgendaDurationMinutes(source)),
    completed_at: source.completed_at,
    end_time: source.end_time,
    source,
  };
}

export function isEventAgendaItemStarted(
  item: EventAgendaSettingsItem,
  currentAgendaItemId?: string | null
) {
  const status = getAgendaRuntimeStatus({ ...item, currentAgendaItemId });
  return status === 'in-progress' || status === 'completed';
}

export function hasStartedAgendaBallot(item: EventAgendaSettingsItem) {
  return [...(item.votes ?? []), ...(item.election ?? [])].some(
    ballot => ballot.status !== VOTE_PHASE.pending || Boolean(ballot.electorate_snapshotted_at)
  );
}

export function getEventAgendaChanges(
  eventId: string,
  original: EventAgendaSettingsItem[],
  rows: EventAgendaEditRow[]
) {
  const ids = new Set(rows.map(row => row.id));
  const deleted = original.filter(row => !ids.has(row.id)).map(row => row.id);
  const added = [];
  const updated = [];

  for (const row of rows) {
    if (!('source' in row)) {
      added.push({ ...row, duration: Number(row.duration) });
      continue;
    }

    const title = row.title === (row.source.title ?? '') ? undefined : row.title.trim();
    const duration =
      row.duration === String(getAgendaDurationMinutes(row.source))
        ? undefined
        : Number(row.duration);
    if (title !== undefined || duration !== undefined)
      updated.push({
        id: row.id,
        ...(title === undefined ? {} : { title }),
        ...(duration === undefined ? {} : { duration }),
      });
  }

  const appendedOrder = [...original.filter(row => ids.has(row.id)), ...added].map(row => row.id);
  const order = rows.some((row, index) => row.id !== appendedOrder[index])
    ? rows.map(row => row.id)
    : undefined;
  if (!added.length && !updated.length && !deleted.length && !order) return null;

  return saveAgendaBatchSchema.safeParse({
    event_id: eventId,
    snapshot: original.map(({ id, updated_at }) => ({ id, updated_at })),
    added,
    updated,
    deleted,
    ...(order ? { order } : {}),
  });
}
