/* @vitest-environment jsdom */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { relativeDay, scheduleLabels, ScheduleDetails } from '../ScheduleDetails';

afterEach(cleanup);

describe('ScheduleDetails', () => {
  it('shows a single time in dated calendar sections and a self-contained date in feeds', () => {
    const start = new Date(2027, 0, 2, 14, 30);
    const props = {
      ...scheduleLabels(start, 'de'),
      dateLabel: relativeDay('Today', 'de'),
      location: 'Rathaus · Saal 2',
    };
    const { container, rerender } = render(<ScheduleDetails {...props} groupedByDate />);
    expect(container.textContent).toBe('14:30Rathaus · Saal 2');
    expect(container.querySelector('.lucide-clock')).toBeTruthy();
    rerender(<ScheduleDetails {...props} />);
    expect(container.textContent).toContain('Heute · 2 JAN');
    expect(container.textContent?.match(/14:30/g)).toHaveLength(1);
    expect(relativeDay('Tomorrow', 'de-DE')).toBe('Morgen');
    expect(relativeDay(null, 'de')).toBeNull();
    expect(relativeDay('Tomorrow', 'en')).toBe('Tomorrow');
  });

  it('formats the meeting interval once and drops zero length ranges', () => {
    const start = new Date(2027, 0, 2, 14, 30);
    const end = new Date(2027, 0, 2, 15, 15);
    expect(scheduleLabels(start, 'de', end).time).toMatch(/^14:30.*15:15/);
    expect(scheduleLabels(start, 'de', start).time).toBe('14:30');
    expect(scheduleLabels(start, 'en', end).time).toMatch(/2:30.*3:15.*PM/);
    expect(scheduleLabels(start, 'de', new Date(2027, 0, 3, 8, 15)).time).toMatch(
      /2.*14:30.*3.*08:15/
    );
  });
});
