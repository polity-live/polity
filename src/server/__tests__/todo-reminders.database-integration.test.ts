import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { enqueueDueTodoReminders } from '@/server/todo-reminders';
import { rows, sqlTransaction } from '@/server/transaction';
import { executeZeroTransaction, createZeroContext } from '@/server/zero-mutate';
import { isLocalTestDatabase } from '@/test/local-database';

it('queues each enabled deadline once, tracks the current assignee, and stages push-only delivery', async () => {
  if (!process.env.ZERO_UPSTREAM_DB || !isLocalTestDatabase(process.env.ZERO_UPSTREAM_DB)) {
    throw new Error('Todo reminder tests require a local test database');
  }
  const [ownerId, assigneeId, pushUserId, assignedId, ownId, pushId, archivedId, oldId] =
    Array.from({ length: 8 }, () => crypto.randomUUID());
  const now = new Date('2031-04-04T10:00:00Z');
  const due = new Date(now.getTime() + 24 * 60 * 60_000);
  const rollback = new Error('rollback todo reminder fixtures');

  await expect(
    executeZeroTransaction(createZeroContext(ownerId), async tx => {
      if (tx.location !== 'server') throw new Error('Server transaction required');
      const sql = sqlTransaction(tx);
      await sql.query('SET LOCAL client_min_messages = warning', []);
      const [existing] = await rows<{ ready: boolean }>(
        sql,
        "SELECT to_regclass('public.todo_reminder_delivery') IS NOT NULL AS ready"
      );
      if (!existing.ready) {
        const migration = await readFile(
          new URL(
            '../../../supabase/migrations/20261215030000_todo_reminders.sql',
            import.meta.url
          ),
          'utf8'
        );
        await tx.dbTransaction.wrappedTransaction.unsafe(migration).simple();
      }

      await sql.query('UPDATE public.todo_reminder_schedule SET active_from = $1', [now]);
      await sql.query('INSERT INTO public."user" (id) VALUES ($1), ($2), ($3)', [
        ownerId,
        assigneeId,
        pushUserId,
      ]);
      await sql.query(
        `
      INSERT INTO public.todo (id, creator_id, title, status, due_date, archived_at)
      VALUES ($1, $6, 'Assigned', 'pending', $8, NULL),
             ($2, $6, 'Personal', 'pending', $8, NULL),
             ($3, $7, 'Push only', 'pending', $8, NULL),
             ($4, $6, 'Archived', 'pending', $8, $9),
             ($5, $6, 'Before activation', 'pending', $9::timestamptz - interval '1 minute', NULL)
    `,
        [assignedId, ownId, pushId, archivedId, oldId, ownerId, pushUserId, due, now]
      );
      await sql.query('INSERT INTO public.todo_assignment (todo_id, user_id) VALUES ($1, $2)', [
        assignedId,
        assigneeId,
      ]);
      await sql.query(
        `
      INSERT INTO public.notification_setting (user_id, delivery_settings, todo_notifications)
      VALUES ($1, '{"inAppNotifications":false,"pushNotifications":true}', '{"overdueAlerts":false}')
      ON CONFLICT (user_id) DO UPDATE SET
        delivery_settings = EXCLUDED.delivery_settings,
        todo_notifications = EXCLUDED.todo_notifications
    `,
        [pushUserId]
      );
      await sql.query(
        `
      INSERT INTO public.push_subscription (user_id, device_id, endpoint, auth, p256dh)
      VALUES ($1, gen_random_uuid(), $2, 'test', 'test')
    `,
        [pushUserId, `https://push.invalid/${pushUserId}`]
      );

      expect(await enqueueDueTodoReminders(new Date(now.getTime() - 1))).toBe(0);
      expect(await enqueueDueTodoReminders(now)).toBe(3);
      expect(await enqueueDueTodoReminders(now)).toBe(0);

      const inbox = await rows<{
        id: string;
        recipient_id: string;
        action_url: string;
        sender_id: null;
      }>(
        sql,
        "SELECT id, recipient_id, action_url, sender_id FROM public.notification WHERE recipient_id = ANY($1::uuid[]) AND type = 'todo_due_soon'",
        [[ownerId, assigneeId, pushUserId]]
      );
      expect(inbox).toHaveLength(2);
      const assigned = inbox.find(row => row.recipient_id === assigneeId)!;
      expect(assigned).toMatchObject({ action_url: `/todos/${assignedId}`, sender_id: null });
      expect(inbox).toContainEqual(
        expect.objectContaining({ recipient_id: ownerId, action_url: `/todos/${ownId}` })
      );
      const push = await rows<{ kind: string; path: string; payload_shape: string }>(
        sql,
        "SELECT payload ->> 'type' AS kind, payload ->> 'actionUrl' AS path, jsonb_typeof(payload) AS payload_shape FROM public.push_delivery_outbox WHERE user_id = $1",
        [pushUserId]
      );
      expect(push).toEqual([
        { kind: 'todo_due_soon', path: `/todos/${pushId}`, payload_shape: 'object' },
      ]);

      await sql.query('DELETE FROM public.todo_assignment WHERE todo_id = $1', [assignedId]);
      await sql.query('INSERT INTO public.todo_assignment (todo_id, user_id) VALUES ($1, $2)', [
        assignedId,
        pushUserId,
      ]);
      expect(
        await rows(sql, 'SELECT public.is_todo_reminder_current($1, $2) AS current', [
          assigned.id,
          assigneeId,
        ])
      ).toEqual([{ current: false }]);
      const overdue = new Date(due.getTime() + 1);
      expect(await enqueueDueTodoReminders(overdue)).toBe(1);
      expect(await enqueueDueTodoReminders(overdue)).toBe(0);
      const notices = await rows(
        sql,
        "SELECT action_url FROM public.notification WHERE type = 'todo_overdue' AND recipient_id = $1",
        [ownerId]
      );
      expect(notices).toEqual([{ action_url: `/todos/${ownId}` }]);
      throw rollback;
    })
  ).rejects.toBe(rollback);
});
