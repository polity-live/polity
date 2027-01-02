import { describe, expect, it, vi } from 'vitest';

import { formatMeetingDate, formatMeetingTime, formatMeetingType } from '../meetingFormatters';

describe('meetingFormatters', () => {
  it('uses the German clock and translates booking formats and seeded event types', () => {
    const morning = new Date(2027, 0, 2, 8, 5).getTime();
    expect(formatMeetingTime(morning, 'de')).toBe('08:05');
    expect(formatMeetingDate(morning, 'de')).toBe('Samstag, 2. Januar 2027');
    const t = (key: string) => key;
    expect(formatMeetingType('working_session', t)).toBe('features.meet.page.workingSession');
    expect(formatMeetingType('assembly', t)).toBe('features.meet.page.assembly');
    expect(formatMeetingType('one-on-one', t)).toBe('pages.create.event.meetingFormats.oneOnOne');
    expect(formatMeetingType('public-meeting', t)).toBe(
      'pages.create.event.meetingFormats.publicMeeting'
    );
  });
  it('formats the meeting date with the documented locale fields', () => {
    const formatter = vi.spyOn(Date.prototype, 'toLocaleDateString').mockReturnValue('date');

    expect(formatMeetingDate('2026-08-01T10:17:00.000Z')).toBe('date');
    expect(formatter).toHaveBeenCalledWith('en-US', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });

    formatter.mockRestore();
  });

  it('formats the meeting time with the documented locale fields', () => {
    const formatter = vi.spyOn(Date.prototype, 'toLocaleTimeString').mockReturnValue('time');

    expect(formatMeetingTime(1_786_184_220_000)).toBe('time');
    expect(formatter).toHaveBeenCalledWith('en-US', {
      hour: 'numeric',
      minute: '2-digit',
    });

    formatter.mockRestore();
  });

  it('turns the first type separator into a display space', () => {
    expect(formatMeetingType('delegate-assembly-extra')).toBe('delegate assembly-extra');
    expect(formatMeetingType('meeting')).toBe('meeting');
  });
});
