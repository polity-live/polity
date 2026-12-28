import { describe, expect, it } from 'vitest';
import {
  buildRecurringEventFields,
  moveRecurrenceStart,
} from '@/features/events/logic/buildRecurringEventFields';
import { parseRRuleToFormState } from '@/features/events/logic/rruleHelpers';
import { formatLocalDateInput, formatLocalTimeInput } from '@/features/shared/logic/localDateTime';

describe('moveRecurrenceStart', () => {
  const start = Date.UTC(2026, 2, 29, 16, 30);

  it('updates a zoned start in its own timezone and preserves the rule and line endings', () => {
    const rule = 'DTSTART;TZID=Europe/Berlin:20260329T180000\r\nRRULE:FREQ=DAILY;COUNT=3';
    expect(moveRecurrenceStart(rule, start, 'UTC')).toBe(
      'DTSTART;TZID=Europe/Berlin:20260329T183000\r\nRRULE:FREQ=DAILY;COUNT=3'
    );
  });

  it('keeps an absolute start in UTC and leaves rules anchored only by the event unchanged', () => {
    expect(
      moveRecurrenceStart('DTSTART:20260329T160000Z\nRRULE:FREQ=DAILY', start, 'Europe/Berlin')
    ).toBe('DTSTART:20260329T163000Z\nRRULE:FREQ=DAILY');
    expect(moveRecurrenceStart('FREQ=DAILY;COUNT=3', start)).toBe('FREQ=DAILY;COUNT=3');
  });
});

describe('buildRecurringEventFields', () => {
  it('clears recurrence fields when recurrence is disabled', () => {
    expect(
      buildRecurringEventFields({
        isRecurring: false,
        recurrence: {
          pattern: 'weekly',
          interval: 1,
          weekdays: [0],
          endDate: '2026-05-26',
        },
      })
    ).toEqual({
      is_recurring: false,
      recurrence_pattern: null,
      recurrence_rule: null,
      recurrence_interval: null,
      recurrence_days: null,
      recurrence_end_date: null,
    });
  });

  it('builds complete recurrence fields for a valid weekly series', () => {
    const result = buildRecurringEventFields({
      isRecurring: true,
      recurrence: {
        pattern: 'weekly',
        interval: 2,
        weekdays: [1, 3],
        endDate: '2026-12-31',
      },
    });

    expect(result.is_recurring).toBe(true);
    expect(result.recurrence_pattern).toBe('weekly');
    expect(result.recurrence_rule).toContain('FREQ=WEEKLY');
    expect(result.recurrence_rule).toContain('INTERVAL=2');
    expect(result.recurrence_days).toEqual([1, 3]);
    expect(formatLocalDateInput(result.recurrence_end_date)).toBe('2026-12-31');
    expect(formatLocalTimeInput(result.recurrence_end_date)).toBe('23:59');
  });

  it('does not persist weekday data for a non-weekly series', () => {
    const result = buildRecurringEventFields({
      isRecurring: true,
      recurrence: {
        pattern: 'daily',
        interval: 1,
        weekdays: [],
        endDate: '2026-12-31',
      },
    });

    expect(result.is_recurring).toBe(true);
    expect(result.recurrence_days).toBeNull();
  });

  it('persists the selected local start and the UTC end of the last day for a zoned series', () => {
    const fields = buildRecurringEventFields({
      isRecurring: true,
      timeZone: 'Europe/Berlin',
      startAt: Date.parse('2026-03-22T17:00:00Z'),
      recurrence: { pattern: 'weekly', interval: 1, weekdays: [6], endDate: '2026-03-29' },
    });

    expect(fields).toMatchObject({
      timezone: 'Europe/Berlin',
      recurrence_end_date: Date.parse('2026-03-29T21:59:59.999Z'),
    });
    expect(fields.recurrence_rule).toMatch(/^DTSTART;TZID=Europe\/Berlin:20260322T180000\nRRULE:/);
    expect(fields.recurrence_rule).toContain('UNTIL=20260329T215959Z');
    expect(parseRRuleToFormState(fields.recurrence_rule!)).toMatchObject({
      weekdays: [6],
      endDate: '2026-03-29',
    });
  });

  it('fails closed for invalid weekly series without weekdays', () => {
    expect(
      buildRecurringEventFields({
        isRecurring: true,
        recurrence: {
          pattern: 'weekly',
          interval: 1,
          weekdays: [],
          endDate: '2026-12-31',
        },
      })
    ).toEqual({
      is_recurring: false,
      recurrence_pattern: null,
      recurrence_rule: null,
      recurrence_interval: null,
      recurrence_days: null,
      recurrence_end_date: null,
    });
  });
});
