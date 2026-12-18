import { describe, expect, it } from 'vitest';
import { createCtx, createTxHarness } from '../../__tests__/test-utils/zeroHarness';
import { insertAgendaBatch, saveEventAgendaBatch } from '../shared-mutators';
import type { AgendaBatchItem } from '../batch-schema';

const eventId = 'event-1';
const ctx = createCtx();

function item(id: string, type: AgendaBatchItem['type']): AgendaBatchItem {
  return {
    id,
    type,
    title: id,
    duration: 15,
    ballot_id: `${id}-ballot`,
    choice_ids: [`${id}-yes`, `${id}-no`, `${id}-abstain`],
  };
}

describe('appending standard agenda points', () => {
  it('uses the current last position and creates one pending ballot for each votable item', async () => {
    const harness = createTxHarness({ location: 'client' });
    harness.queueRunResults([{ id: 'existing', order_index: 9 }]);
    const rows = [item('first', 'vote'), item('second', 'discussion'), item('third', 'election')];

    await insertAgendaBatch(harness.tx as never, ctx, eventId, rows);

    expect(
      harness.mutation('agenda_item', 'insert').mock.calls.map(([row]) => [row.id, row.order_index])
    ).toEqual([
      ['first', 10],
      ['second', 11],
      ['third', 12],
    ]);
    expect(harness.mutation('vote', 'insert')).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ agenda_item_id: 'first', status: 'pending', amendment_id: null })
    );
    expect(
      harness.mutation('vote_choice', 'insert').mock.calls.map(([choice]) => choice.label)
    ).toEqual(['Yes', 'No', 'Abstain']);
    expect(harness.mutation('election', 'insert')).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        agenda_item_id: 'third',
        status: 'pending',
        election_mode: 'single',
      })
    );
  });

  it('does not reinsert previously committed items or their ballots on replay', async () => {
    const harness = createTxHarness({ location: 'client' });
    harness.queueRunResults([{ id: 'first', order_index: 1, creator_id: ctx.userID }]);

    expect(
      await insertAgendaBatch(harness.tx as never, ctx, eventId, [item('first', 'vote')])
    ).toEqual([]);
    expect(harness.mutation('agenda_item', 'insert')).not.toHaveBeenCalled();
    expect(harness.mutation('vote', 'insert')).not.toHaveBeenCalled();
  });
});

describe('saving agenda edits', () => {
  const event = { id: eventId, status: 'pending', current_agenda_item_id: null };
  const opening = {
    id: 'existing',
    event_id: eventId,
    order_index: 1,
    title: 'Opening',
    updated_at: 20,
  };
  const removed = {
    id: 'old',
    event_id: eventId,
    order_index: 2,
    title: 'Old business',
    updated_at: 25,
  };
  const snapshot = [
    { id: opening.id, updated_at: 20 },
    { id: removed.id, updated_at: 25 },
  ];

  it('updates, removes and reorders existing rows while creating new rows', async () => {
    const harness = createTxHarness({ location: 'client' });
    harness.queueRunResults(
      event,
      [removed, opening],
      [{ id: 'old-vote', status: 'pending' }],
      [],
      [],
      removed,
      opening,
      [opening],
      undefined,
      opening
    );

    await saveEventAgendaBatch(harness.tx as never, ctx, {
      event_id: eventId,
      snapshot,
      added: [item('new', 'discussion')],
      updated: [{ id: opening.id, title: 'Welcome' }],
      deleted: [removed.id],
      order: ['new', opening.id],
    });

    expect(harness.mutation('vote', 'delete')).toHaveBeenCalledExactlyOnceWith({ id: 'old-vote' });
    expect(harness.mutation('agenda_item', 'delete')).toHaveBeenCalledExactlyOnceWith({
      id: removed.id,
    });
    expect(harness.mutation('agenda_item', 'insert')).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: 'new', title: 'new' })
    );
    expect(harness.mutation('agenda_item', 'update').mock.calls.map(([row]) => row)).toEqual([
      expect.objectContaining({ id: opening.id, title: 'Welcome' }),
      expect.objectContaining({ id: 'new', order_index: 1 }),
      expect.objectContaining({ id: opening.id, order_index: 2 }),
    ]);
  });

  it('leaves the live agenda intact when the draft is stale', async () => {
    const harness = createTxHarness({ location: 'client' });
    harness.queueRunResults(event, [opening, { ...removed, updated_at: 31 }]);

    expect(
      await saveEventAgendaBatch(harness.tx as never, ctx, {
        event_id: eventId,
        snapshot,
        added: [],
        updated: [],
        deleted: [removed.id],
      })
    ).toBeUndefined();
    expect(harness.mutation('agenda_item', 'delete')).not.toHaveBeenCalled();
  });

  it('preserves a vote that has already started even if its agenda point is pending', async () => {
    const harness = createTxHarness({ location: 'client' });
    harness.queueRunResults(
      event,
      [opening, removed],
      [{ id: 'old-vote', status: 'final' }],
      [],
      []
    );

    expect(
      await saveEventAgendaBatch(harness.tx as never, ctx, {
        event_id: eventId,
        snapshot,
        added: [],
        updated: [],
        deleted: [removed.id],
      })
    ).toBeUndefined();
    expect(harness.mutation('agenda_item', 'delete')).not.toHaveBeenCalled();
    expect(harness.mutation('vote', 'delete')).not.toHaveBeenCalled();
  });
});
