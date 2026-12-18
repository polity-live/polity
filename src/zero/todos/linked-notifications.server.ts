import { afterCommit } from '@/server/after-commit';
import type { Transaction } from '@rocicorp/zero';
import { applyTodoQueryAccess } from '../rbac/query-access';
import { zql, type Schema } from '../schema';
import { fireNotification } from '../server-notify';

interface TodoLinks {
  id: string;
  title?: string | null;
  event_id?: string | null;
  amendment_id?: string | null;
  group_id?: string | null;
}

export async function notifyNewTodoLinks(
  tx: Transaction<Schema>,
  senderId: string,
  todo: TodoLinks,
  assignedUserId?: string
) {
  const { event_id: eventId, amendment_id: amendmentId, group_id: groupId } = todo;
  if (!eventId && !amendmentId && !groupId) return;

  const scopes = await Promise.all([
    eventId
      ? tx
          .run(
            zql.event
              .where('id', eventId)
              .related('participants', q =>
                q.where('status', 'IN', ['active', 'confirmed', 'member', 'admin'])
              )
              .one()
          )
          .then(event => ({
            entityType: 'event' as const,
            entityId: eventId,
            ids: [event?.creator_id, ...(event?.participants ?? []).map(row => row.user_id)],
          }))
      : null,
    amendmentId
      ? tx
          .run(
            zql.amendment
              .where('id', amendmentId)
              .related('collaborators', q =>
                q.where('status', 'IN', ['active', 'collaborator', 'member', 'admin'])
              )
              .one()
          )
          .then(amendment => ({
            entityType: 'amendment' as const,
            entityId: amendmentId,
            ids: [
              amendment?.created_by_id,
              ...(amendment?.collaborators ?? []).map(row => row.user_id),
            ],
          }))
      : null,
    groupId
      ? tx
          .run(
            zql.group
              .where('id', groupId)
              .related('memberships', q => q.where('status', 'IN', ['active', 'member', 'admin']))
              .one()
          )
          .then(group => ({
            entityType: 'group' as const,
            entityId: groupId,
            ids: [group?.owner_id, ...(group?.memberships ?? []).map(row => row.user_id)],
          }))
      : null,
  ]);
  // Use the most specific context when several links reach the same person.
  const notified = new Set([senderId, assignedUserId]);
  for (const scope of scopes) {
    if (!scope) continue;
    const { entityType, entityId, ids } = scope;
    const params = {
      senderId,
      entityType,
      entityId,
      todoId: todo.id,
      todoTitle: todo.title || 'Task',
    };
    const key = `todo-linked:${todo.id}:${entityType}:${entityId}`;
    const recipientIds = [...new Set(ids)].filter((id): id is string =>
      Boolean(id && !notified.has(id))
    );
    const readableRecipients = await Promise.all(
      recipientIds.map(async id => ({
        id,
        todo: await tx.run(applyTodoQueryAccess(zql.todo.where('id', todo.id), id).one()),
      }))
    );
    void afterCommit(key, async () => {
      await fireNotification('notifyLinkedTodoCreated', params);
      await Promise.all(
        readableRecipients
          .filter(row => row.todo)
          .map(({ id }) =>
            fireNotification('notifyLinkedTodoCreated', { ...params, recipientUserId: id })
          )
      );
    });
    for (const { id, todo: readable } of readableRecipients) {
      if (readable) notified.add(id);
    }
  }
}
