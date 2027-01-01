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

function formatRecurrenceStart(startAt: number, timeZone?: string) {
  const date = new Date(startAt);
  return (timeZone ? toFloatingRecurrenceDate(date, timeZone) : date)
    .toISOString()
    .replace(/[-:]|\.\d{3}Z$/g, '');
}

export function moveRecurrenceStart(rule: string, startAt: number, timeZone?: string | null) {
  return rule.replace(
    /^(DTSTART(?:;TZID=([^:\r\n]+))?:)\d{8}T\d{6}(Z?)(?=\r?$)/im,
    (line, prefix: string, ruleZone: string | undefined, utc: string) => {
      const zone = utc ? undefined : getSeriesTimeZone(ruleZone ?? timeZone);
      if (ruleZone && !zone) return line;
      return `${prefix}${formatRecurrenceStart(startAt, zone)}${utc}`;
    }
  );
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

  const localStart = zone && startAt != null ? formatRecurrenceStart(startAt, zone) : null;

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
