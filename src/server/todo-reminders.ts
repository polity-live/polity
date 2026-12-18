import { translate } from '@/features/shared/hooks/use-translation';
import { applyTodoQueryAccess } from '@/zero/rbac/query-access';
import { zql } from '@/zero/schema';
import { buildDirectPushPayload } from './push-delivery-service';
import { rows, sqlTransaction } from './transaction';
import { executeZeroRead } from './zero-mutate';

type ReminderKind = 'todo_due_soon' | 'todo_overdue';
interface ReminderCandidate {
  todo_id: string;
  due_at: Date | string;
  recipient_id: string;
  kind: ReminderKind;
  in_app: boolean;
}

const BATCH_SIZE = 50;

const CANDIDATES = `
  SELECT todo.id AS todo_id, todo.due_date AS due_at, recipient.user_id AS recipient_id,
         reminder.kind,
         (settings.delivery_settings -> 'inAppNotifications') IS DISTINCT FROM 'false'::jsonb AS in_app
  FROM public.todo todo
  CROSS JOIN public.todo_reminder_schedule schedule
  CROSS JOIN LATERAL (
    SELECT assignment.user_id FROM public.todo_assignment assignment WHERE assignment.todo_id = todo.id
    UNION
    SELECT todo.creator_id WHERE NOT EXISTS (
      SELECT 1 FROM public.todo_assignment assignment WHERE assignment.todo_id = todo.id
    )
  ) recipient
  CROSS JOIN LATERAL (
    SELECT CASE WHEN todo.due_date <= $1::timestamptz THEN 'todo_overdue' ELSE 'todo_due_soon' END AS kind
  ) reminder
  LEFT JOIN public.notification_setting settings ON settings.user_id = recipient.user_id
  WHERE todo.due_date >= schedule.active_from
    AND todo.due_date <= $1::timestamptz + interval '24 hours'
    AND todo.completed_at IS NULL
    AND todo.archived_at IS NULL
    AND todo.tutorial_run_id IS NULL
    AND COALESCE(todo.status, 'pending') NOT IN ('completed', 'cancelled')
    AND (settings.todo_notifications -> CASE reminder.kind
      WHEN 'todo_overdue' THEN 'overdueAlerts' ELSE 'dueDateReminders' END) IS DISTINCT FROM 'false'::jsonb
    AND (
      (settings.delivery_settings -> 'inAppNotifications') IS DISTINCT FROM 'false'::jsonb
      OR (settings.delivery_settings -> 'pushNotifications') IS DISTINCT FROM 'false'::jsonb
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.todo_reminder_delivery delivered
      WHERE delivered.todo_id = todo.id AND delivered.due_at = todo.due_date
        AND delivered.recipient_id = recipient.user_id AND delivered.kind = reminder.kind
    )
  ORDER BY todo.due_date, todo.id, recipient.user_id
  LIMIT $2
`;

const CLAIM_AND_ENQUEUE = `
  WITH claimed AS (
    INSERT INTO public.todo_reminder_delivery (todo_id, due_at, recipient_id, kind, notification_id)
    VALUES ($1::uuid, $2::timestamptz, $3::uuid, $4, $5::uuid)
    ON CONFLICT (todo_id, due_at, recipient_id, kind) DO NOTHING
    RETURNING notification_id
  ), inbox AS (
    INSERT INTO public.notification (id, recipient_id, type, title, message, action_url, related_entity_type)
    SELECT notification_id, $3::uuid, $4, $6, $7, $8, 'todo' FROM claimed WHERE $9::boolean
  )
  SELECT CASE WHEN NOT $9::boolean THEN
    public.enqueue_direct_push_delivery($3::uuid, 'direct:' || notification_id::text, $10::jsonb)
  END FROM claimed
`;

/** Reuse the scheduler's authenticated tick and the existing durable push queue. */
export async function enqueueDueTodoReminders(now = new Date()): Promise<number> {
  return executeZeroRead(async tx => {
    const sql = sqlTransaction(tx);
    const candidates = await rows<ReminderCandidate>(sql, CANDIDATES, [
      now.toISOString(),
      BATCH_SIZE,
    ]);
    let queued = 0;
    for (const candidate of candidates) {
      const todo = await tx.run(
        applyTodoQueryAccess(zql.todo.where('id', candidate.todo_id), candidate.recipient_id).one()
      );
      if (!todo) continue;

      const type = candidate.kind;
      const overdue = type === 'todo_overdue';
      const notificationId = crypto.randomUUID();
      const copy = {
        type,
        title: translate(
          overdue
            ? 'generated.inline.0426_task_overdue_a20686e7'
            : 'generated.inline.0424_task_due_soon_dd4ed377'
        ),
        message: translate(
          overdue
            ? 'generated.inline.0427_todotitle_is_overdue_000e6737'
            : 'features.notifications.generated.messages.todoDueWithinDay',
          {
            todoTitle: todo.title ?? 'Task',
          }
        ),
        actionUrl: `/todos/${todo.id}`,
      };
      const claimed = await rows(sql, CLAIM_AND_ENQUEUE, [
        todo.id,
        candidate.due_at,
        candidate.recipient_id,
        type,
        notificationId,
        copy.title,
        copy.message,
        copy.actionUrl,
        candidate.in_app,
        buildDirectPushPayload(notificationId, copy),
      ]);
      queued += claimed.length;
    }
    return queued;
  });
}
