import {
  agendaBatchDurationSchema,
  agendaBatchItemSchema,
  type AgendaBatchItem,
} from '@/zero/agendas/batch-schema';
import {
  calculateAgendaEndTime,
  getAgendaDurationMinutes,
  getValidTimestamp,
} from '@/zero/agendas/agenda-times';

export type AgendaBatchDraft = Omit<AgendaBatchItem, 'duration'> & { duration: string };

export function createAgendaBatchDraft(title = ''): AgendaBatchDraft {
  return {
    id: crypto.randomUUID(),
    type: 'discussion',
    title,
    duration: String(getAgendaDurationMinutes({})),
    ballot_id: crypto.randomUUID(),
    choice_ids: [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()],
  };
}

export function readAgendaBatchDraft(row: AgendaBatchDraft) {
  return agendaBatchItemSchema.safeParse({ ...row, duration: Number(row.duration) });
}

export type AgendaEditFields = Pick<AgendaBatchDraft, 'id' | 'type' | 'title' | 'duration'>;
export type AgendaTimingRow = Pick<AgendaEditFields, 'title' | 'duration'> & {
  completed_at?: number | null;
  end_time?: number | null;
};

export function moveAgendaBatchRow<Row>(rows: Row[], from: number, to: number) {
  if (from === to || from < 0 || from >= rows.length || to < 0 || to >= rows.length) return rows;
  const reordered = [...rows];
  const [row] = reordered.splice(from, 1);
  reordered.splice(to, 0, row);
  return reordered;
}

export interface AgendaBatchSchedule {
  start?: number | null;
  end?: number | null;
  existingItems?: Parameters<typeof calculateAgendaEndTime>[1];
}

export function getAgendaBatchTiming(
  rows: readonly AgendaTimingRow[],
  schedule: AgendaBatchSchedule
) {
  const added = rows.map(row => ({ ...row, duration: Number(row.duration) }));
  if (!added.every(row => agendaBatchDurationSchema.safeParse(row.duration).success)) return null;
  const minutes = added.reduce((total, item) => total + item.duration, 0);
  const start = getValidTimestamp(schedule.start);
  const end = getValidTimestamp(schedule.end);
  const projectedEnd =
    start &&
    getValidTimestamp(calculateAgendaEndTime(start, [...(schedule.existingItems ?? []), ...added]));
  return {
    minutes,
    extendedEnd:
      added.length && end && projectedEnd && projectedEnd > end ? projectedEnd : undefined,
  };
}
