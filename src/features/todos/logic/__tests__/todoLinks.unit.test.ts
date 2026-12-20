import { expect, it } from 'vitest';
import { getTodoLinkUpdates } from '../todoLinks';

it('keeps unspecified relationships and clears only an explicitly removed target', () => {
  expect(getTodoLinkUpdates()).toEqual({});
  expect(getTodoLinkUpdates({ event: null })).toEqual({ event_id: null });
  expect(getTodoLinkUpdates({ amendment: null })).toEqual({ amendment_id: null });
  expect(
    getTodoLinkUpdates({
      event: { id: 'event', title: 'Meeting' },
      amendment: { id: 'amendment', title: 'Proposal' },
    })
  ).toEqual({ event_id: 'event', amendment_id: 'amendment' });
});
