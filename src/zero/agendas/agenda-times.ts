const DEFAULT_AGENDA_DURATION_MINUTES = 30;
const MAX_DATE_TIMESTAMP = 8.64e15;

interface AgendaCalculableItem {
  id: string;
  event_id?: string | null;
  order_index?: number | null;
  duration?: number | null;
  completed_at?: number | null;
  end_time?: number | null;
  event?: { start_date?: number | null } | null;
}

export function getAgendaDurationMinutes(item: { duration?: number | null }) {
  return typeof item.duration === 'number' && Number.isFinite(item.duration) && item.duration > 0
    ? item.duration
    : DEFAULT_AGENDA_DURATION_MINUTES;
}

export function getValidTimestamp(value: number | null | undefined) {
  return typeof value === 'number' && value > 0 && value <= MAX_DATE_TIMESTAMP ? value : undefined;
}

export function calculateAgendaEndTime(
  start: number,
  items: readonly Pick<AgendaCalculableItem, 'duration' | 'completed_at' | 'end_time'>[]
) {
  return items.reduce((time, item) => {
    return (
      getValidTimestamp(item.completed_at) ??
      getValidTimestamp(item.end_time) ??
      time + getAgendaDurationMinutes(item) * 60_000
    );
  }, start);
}

export function withCalculatedAgendaTimes<T extends AgendaCalculableItem>(
  items: T[]
): (T & {
  calculated_start_time?: number;
  calculated_end_time?: number;
})[] {
  const timingByAgendaItemId = new Map<string, { start: number; end: number }>();
  const agendaItemsByEventId = new Map<string, T[]>();

  for (const item of items) {
    if (!item.event_id) {
      continue;
    }

    const existingItems = agendaItemsByEventId.get(item.event_id) ?? [];
    existingItems.push(item);
    agendaItemsByEventId.set(item.event_id, existingItems);
  }

  for (const eventItems of agendaItemsByEventId.values()) {
    const sortedEventItems = [...eventItems].sort(
      (left, right) => (left.order_index ?? 0) - (right.order_index ?? 0)
    );

    const eventStartTime = getValidTimestamp(sortedEventItems[0]?.event?.start_date);
    if (eventStartTime === undefined) {
      continue;
    }

    let currentStartTime = eventStartTime;
    for (const item of sortedEventItems) {
      const durationMinutes = getAgendaDurationMinutes(item);
      const calculatedEndTime = currentStartTime + durationMinutes * 60_000;
      const actualEndTime =
        getValidTimestamp(item.completed_at) ?? getValidTimestamp(item.end_time);

      timingByAgendaItemId.set(item.id, {
        start: currentStartTime,
        end: calculatedEndTime,
      });

      currentStartTime = actualEndTime ?? calculatedEndTime;
    }
  }

  return items.map(item => {
    const timing = timingByAgendaItemId.get(item.id);
    return {
      ...item,
      calculated_start_time: timing?.start,
      calculated_end_time: timing?.end,
    };
  });
}
