import {
  buildRRule,
  getSeriesTimeZone,
  toFloatingRecurrenceDate,
  type RecurrenceFormState,
} from './rruleHelpers';
import {
  toLocalEndOfDayTimestamp,
  toTimestampInTimeZone,
} from '@/features/shared/logic/localDateTime';

interface BuildRecurringEventFieldsArgs {
  isRecurring: boolean;
  recurrence?: RecurrenceFormState | null;
  timeZone?: string | null;
  startAt?: number | null;
}

export function buildRecurringEventFields({
  isRecurring,
  recurrence,
  timeZone,
  startAt,
}: BuildRecurringEventFieldsArgs) {
  if (!isRecurring || !recurrence || recurrence.pattern === 'none') {
    return {
      is_recurring: false,
      recurrence_pattern: null,
      recurrence_rule: null,
      recurrence_interval: null,
      recurrence_days: null,
      recurrence_end_date: null,
    };
  }

  const zone = getSeriesTimeZone(timeZone);
  const recurrenceRule = buildRRule(recurrence, zone);

  if (!recurrenceRule) {
    return {
      is_recurring: false,
      recurrence_pattern: null,
      recurrence_rule: null,
      recurrence_interval: null,
      recurrence_days: null,
      recurrence_end_date: null,
    };
  }

  const localStart =
    zone && startAt != null
      ? toFloatingRecurrenceDate(new Date(startAt), zone)
          .toISOString()
          .replace(/[-:]|\.\d{3}Z$/g, '')
      : null;

  return {
    is_recurring: true,
    recurrence_pattern: recurrence.pattern,
    recurrence_rule: localStart
      ? `DTSTART;TZID=${zone}:${localStart}\nRRULE:${recurrenceRule}`
      : recurrenceRule,
    ...(localStart ? { timezone: zone } : {}),
    recurrence_interval: recurrence.interval,
    recurrence_days:
      recurrence.pattern === 'weekly' && recurrence.weekdays.length > 0
        ? recurrence.weekdays
        : null,
    recurrence_end_date: zone
      ? toTimestampInTimeZone(recurrence.endDate, zone, { dateOnlyBoundary: 'end' })
      : toLocalEndOfDayTimestamp(recurrence.endDate),
  };
}
