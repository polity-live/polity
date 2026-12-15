import { describe, expect, it } from 'vitest';
import {
  createAgendaBatchDraft,
  getAgendaBatchTiming,
  moveAgendaBatchRow,
  readAgendaBatchDraft,
} from '../agendaBatchDraft';

describe('agenda batch drafts', () => {
  it('keeps identifiers, durations and types attached to each row while reordering a long list', () => {
    const rows = Array.from({ length: 30 }, (_, index) =>
      createAgendaBatchDraft(`TOP ${index + 1}`)
    );
    const last = { ...rows[29], duration: '45', type: 'vote' as const };
    rows[29] = last;

    const reordered = moveAgendaBatchRow(rows, 29, 0);

    expect(reordered).toEqual([last, ...rows.slice(0, 29)]);
    expect(readAgendaBatchDraft(reordered[0]).data).toEqual({ ...last, duration: 45 });
  });

  it('validates required titles and whole positive minutes', () => {
    const row = createAgendaBatchDraft('  Budget  ');
    expect(readAgendaBatchDraft(row).data).toMatchObject({ title: 'Budget', duration: 30 });
    expect(readAgendaBatchDraft({ ...row, title: ' ' }).success).toBe(false);
    for (const duration of ['', '0', '-1', '1.5']) {
      expect(readAgendaBatchDraft({ ...row, duration }).success).toBe(false);
    }
  });

  it('previews an extended end using actual completion time from the existing agenda', () => {
    const start = Date.UTC(2026, 11, 14, 9);
    const row = { ...createAgendaBatchDraft('Budget'), duration: '40' };
    const schedule = {
      start,
      end: start + 45 * 60_000,
      existingItems: [{ duration: 10, completed_at: start + 20 * 60_000 }],
    };
    expect(getAgendaBatchTiming([row], schedule)).toEqual({
      minutes: 40,
      extendedEnd: start + 60 * 60_000,
    });
    expect(getAgendaBatchTiming([{ ...row, duration: '20' }], schedule)).toEqual({
      minutes: 20,
      extendedEnd: undefined,
    });
  });
});
