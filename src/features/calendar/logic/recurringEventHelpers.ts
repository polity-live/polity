/**
 * Pure helper functions for recurring event date calculations.
 * Uses rrule.js for RFC 5545 RRULE parsing.
 */

import { RRule } from 'rrule';
import { TZDate, tzOffset } from '@date-fns/tz';
import { millisecondsInDay, millisecondsInMinute } from 'date-fns/constants';
import { getSeriesTimeZone, toFloatingRecurrenceDate } from '@/features/events/logic/rruleHelpers';
import type { EventForCalendarRow } from '@/zero/events/queries';

type EventException = EventForCalendarRow['exceptions'][number];

/** Normalize a date value into epoch ms for comparison (strips time to date-only). */
function toDateKey(val: number | Date | string, timeZone?: string): string {
  const timestamp = new Date(val);
  const d = timeZone ? new TZDate(timestamp, timeZone) : timestamp;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function fromFloatingDate(date: Date, timeZone: string) {
  const wallTime = date.getTime();
  const offsetBefore = tzOffset(timeZone, new Date(wallTime - millisecondsInDay));
  const withOffsetBefore = new Date(wallTime - offsetBefore * millisecondsInMinute);
  if (tzOffset(timeZone, withOffsetBefore) === offsetBefore) return withOffsetBefore;

  const offsetAfter = tzOffset(timeZone, new Date(wallTime + millisecondsInDay));
  const withOffsetAfter = new Date(wallTime - offsetAfter * millisecondsInMinute);
  // Use the first occurrence of a repeated local time and advance by the gap when the clock jumps.
  return tzOffset(timeZone, withOffsetAfter) === offsetAfter ? withOffsetAfter : withOffsetBefore;
}

function getOccurrences(
  options: RRule['origOptions'],
  rawRule: string,
  eventStart: Date,
  rangeStart: Date,
  rangeEnd: Date,
  timeZone?: string
) {
  if (!timeZone) {
    return new RRule({ ...options, tzid: undefined, dtstart: eventStart }).between(
      rangeStart,
      rangeEnd,
      true
    );
  }

  // Let RRule advance the wall-clock fields in UTC and resolve each result in the series zone.
  const floatingStart = toFloatingRecurrenceDate(eventStart, timeZone);
  const absoluteUntil = /\bUNTIL=\d{8}T\d{6}Z(?:;|$)/im.test(rawRule) ? options.until : null;
  // Pad UTC bounds before matching them against wall-clock fields, then filter the actual instants.
  const rule = new RRule({
    ...options,
    tzid: undefined,
    dtstart: floatingStart,
    until: absoluteUntil ? new Date(absoluteUntil.getTime() + millisecondsInDay) : options.until,
  });
  return rule
    .between(
      new Date(rangeStart.getTime() - millisecondsInDay),
      new Date(rangeEnd.getTime() + millisecondsInDay),
      true
    )
    .map(occurrence =>
      occurrence.getTime() === floatingStart.getTime()
        ? eventStart
        : fromFloatingDate(occurrence, timeZone)
    )
    .filter(
      occurrence =>
        occurrence >= rangeStart &&
        occurrence <= rangeEnd &&
        (!absoluteUntil || occurrence <= absoluteUntil)
    );
}

type RecurringEvent = EventForCalendarRow;

type RecurringEventInstance = RecurringEvent & {
  isRecurringInstance?: boolean;
  recurringParentId?: string;
  instanceDate?: string;
};

export const generateRecurringInstances = (
  event: RecurringEvent,
  rangeStart: Date,
  rangeEnd: Date,
  exceptions?: readonly EventException[]
): RecurringEventInstance[] => {
  if (!event.is_recurring || !event.recurrence_rule) {
    return [event];
  }

  if (!event.start_date || !event.end_date) {
    return [event];
  }

  const options = RRule.fromString(event.recurrence_rule).origOptions;
  // Legacy bookings are keyed by UTC occurrence instants. New bookable series carry TZID in their rule.
  const timeZone = getSeriesTimeZone(options.tzid ?? (event.is_bookable ? null : event.timezone));
  const cancelledDates = new Set<string>();
  const modifiedDates = new Map<string, EventException>();
  if (exceptions) {
    for (const ex of exceptions) {
      const key = toDateKey(ex.original_date, timeZone);
      if (ex.action === 'cancelled') {
        cancelledDates.add(key);
      } else if (ex.action === 'modified') {
        modifiedDates.set(key, ex);
      }
    }
  }

  const eventStart = new Date(event.start_date);
  const eventEnd = new Date(event.end_date);
  const duration = eventEnd.getTime() - eventStart.getTime();

  const occurrences = getOccurrences(
    options,
    event.recurrence_rule,
    eventStart,
    rangeStart,
    rangeEnd,
    timeZone
  );
  const instances: RecurringEventInstance[] = [];
  const MAX_INSTANCES = 365;

  for (let i = 0; i < occurrences.length && instances.length < MAX_INSTANCES; i++) {
    const occStart = occurrences[i];
    const dateKey = toDateKey(occStart, timeZone);

    // Skip cancelled occurrences
    if (cancelledDates.has(dateKey)) continue;

    const occEnd = new Date(occStart.getTime() + duration);
    const isFirst = occStart.getTime() === eventStart.getTime();
    const modification = modifiedDates.get(dateKey);

    instances.push({
      ...event,
      id: isFirst ? event.id : `${event.id}_rrule_${i}`,
      start_date: modification?.new_start_date
        ? new Date(modification.new_start_date).getTime()
        : occStart.getTime(),
      end_date: modification?.new_end_date
        ? new Date(modification.new_end_date).getTime()
        : occEnd.getTime(),
      title: modification?.new_title ?? event.title,
      description: modification?.new_description ?? event.description,
      location_name: modification?.new_location_name ?? event.location_name,
      country: modification?.new_country ?? event.country,
      region: modification?.new_region ?? event.region,
      post_code: modification?.new_post_code ?? event.post_code,
      city: modification?.new_city ?? event.city,
      street: modification?.new_street ?? event.street,
      house_number: modification?.new_house_number ?? event.house_number,
      isRecurringInstance: !isFirst,
      recurringParentId: !isFirst ? event.id : undefined,
      instanceDate: dateKey,
    });
  }

  return instances;
};
