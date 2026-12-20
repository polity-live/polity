import { expect, it, vi } from 'vitest';
import type { Transaction } from '@rocicorp/zero';
import type { Schema } from '../../schema';
import { notifyNewTodoLinks } from '../linked-notifications.server';

const mocks = vi.hoisted(() => ({ fire: vi.fn(), afterCommit: vi.fn() }));

vi.mock('@/server/after-commit', () => ({ afterCommit: mocks.afterCommit }));
vi.mock('../../server-notify', () => ({ fireNotification: mocks.fire }));
vi.mock('../../rbac/query-access', () => ({
  applyTodoQueryAccess: (_query: unknown, userId: string) => ({
    one: () => ({ visibleTo: userId }),
  }),
}));
vi.mock('../../schema', () => {
  const scoped = (table: string) => ({
    where: () => ({
      related: (_relation: string, callback: (query: { where: () => void }) => void) => {
        callback({ where: () => undefined });
        return { one: () => ({ table }) };
      },
    }),
  });
  return {
    zql: {
      event: scoped('event'),
      amendment: scoped('amendment'),
      group: scoped('group'),
      todo: scoped('todo'),
    },
  };
});

it('sends one scoped notification per readable recipient only after commit', async () => {
  const run = vi.fn(async (query: { table?: string; visibleTo?: string }) => {
    if (query.table === 'event') {
      return {
        creator_id: 'sender',
        participants: ['recipient', 'assigned', 'hidden', 'recipient'].map(user_id => ({
          user_id,
        })),
      };
    }
    if (query.table === 'amendment') return { created_by_id: 'recipient' };
    if (query.table === 'group') return { owner_id: 'other-recipient' };
    return query.visibleTo === 'hidden' ? undefined : { id: 'todo' };
  });
  const tx = { run } as unknown as Transaction<Schema>;
  await notifyNewTodoLinks(tx, 'sender', { id: 'unlinked-todo' });
  expect(run).not.toHaveBeenCalled();

  await notifyNewTodoLinks(
    tx,
    'sender',
    { id: 'todo', event_id: 'event', amendment_id: 'amendment', group_id: 'group' },
    'assigned'
  );
  expect(mocks.fire).not.toHaveBeenCalled();
  expect(mocks.afterCommit.mock.calls.map(([key]) => key)).toEqual([
    'todo-linked:todo:event:event',
    'todo-linked:todo:amendment:amendment',
    'todo-linked:todo:group:group',
  ]);
  for (const [, notify] of mocks.afterCommit.mock.calls) await notify();

  expect(
    mocks.fire.mock.calls
      .map(([, payload]) => [payload.entityType, payload.recipientUserId])
      .filter(([, recipient]) => recipient !== undefined)
  ).toEqual([
    ['event', 'recipient'],
    ['group', 'other-recipient'],
  ]);
});
