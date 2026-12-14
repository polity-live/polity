import { getAgendaDurationMinutes, getValidTimestamp } from '@/zero/agendas/agenda-times';

export interface AgendaDisplayTimesInput {
  status?: string | null;
  duration?: number | null;
  closing_end_time?: number | null;
  activated_at?: number | null;
  completed_at?: number | null;
  start_time?: number | null;
  end_time?: number | null;
  calculated_start_time?: number | null;
  calculated_end_time?: number | null;
}

export function getAgendaDisplayTimes(input: AgendaDisplayTimesInput) {
  const actualStartTime =
    getValidTimestamp(input.activated_at) ?? getValidTimestamp(input.start_time);
  const actualEndTime = getValidTimestamp(input.completed_at) ?? getValidTimestamp(input.end_time);
  const explicitClosingEndTime = getValidTimestamp(input.closing_end_time);
  const effectiveStartTime = actualStartTime ?? getValidTimestamp(input.calculated_start_time);
  const isCompleted = input.status === 'completed' || actualEndTime !== undefined;
  const isOngoing =
    !isCompleted &&
    (input.status === 'in-progress' || input.status === 'active' || actualStartTime !== undefined);
  const expectedEndTime =
    !isCompleted && isOngoing
      ? (explicitClosingEndTime ??
        (effectiveStartTime
          ? getValidTimestamp(effectiveStartTime + getAgendaDurationMinutes(input) * 60_000)
          : undefined))
      : undefined;

  return {
    actualStartTime,
    actualEndTime,
    expectedEndTime,
    displayStartTime: effectiveStartTime,
    displayEndTime:
      actualEndTime ??
      expectedEndTime ??
      explicitClosingEndTime ??
      getValidTimestamp(input.calculated_end_time),
  };
}
