import { defineMutator } from '@rocicorp/zero';
import { afterCommit } from '@/server/after-commit';
import { mutators } from '../mutators';
import { zql } from '../schema';
import { fireNotification } from '../server-notify';
import { groupName, userName } from '../server-helpers';
import { notifyNewTodoLinks } from './linked-notifications.server';
import {
  createTodoSchema,
  createTodoFullMutatorSchema,
  updateTodoSchema,
  deleteTodoSchema,
  toggleCompleteTodoSchema,
  archiveTodoSchema,
  unarchiveTodoSchema,
  createTodoAssignmentSchema,
  deleteTodoAssignmentSchema,
} from './schema';

const SHARED_TODO_FIELDS = ['title', 'status', 'priority', 'due_date'] as const;

type TodoMutationTx = Parameters<typeof mutators.todos.update.fn>[0]['tx'];

async function notifyTodoChange(
  tx: TodoMutationTx,
  senderId: string,
  todo: { id: string; group_id?: string | null; creator_id: string },
  todoTitle: string,
  completed: boolean
) {
  const { id: todoId, group_id: groupId, creator_id: creatorId } = todo;
  const assignments = await tx.run(zql.todo_assignment.where('todo_id', todoId));
  const recipients = new Set(assignments.map(assignment => assignment.user_id));
  recipients.delete(senderId);
  if (completed) recipients.delete(creatorId);

  const name = groupId && recipients.size ? await groupName(tx, groupId) : undefined;
  for (const recipientUserId of recipients) {
    if (!recipientUserId) continue;
    const notification = { senderId, recipientUserId, todoId, todoTitle };
    if (groupId && name !== undefined) {
      fireNotification('notifyTodoUpdated', { ...notification, groupId, groupName: name });
    } else {
      fireNotification('notifyStandaloneTodoUpdated', notification);
    }
  }

  if (completed && creatorId !== senderId) {
    const senderName = await userName(tx, senderId);
    void afterCommit(`todo-completed:${todoId}`, () =>
      fireNotification('notifyTodoCompleted', {
        senderId,
        senderName,
        recipientUserId: creatorId,
        todoId,
        todoTitle,
      })
    );
  }
}

/** Server-only mutators — override the shared mutators with additional server-side logic (e.g. notifications). */
export const todoServerMutators = {
  create: defineMutator(createTodoSchema, async ({ tx, ctx, args }) => {
    await mutators.todos.create.fn({ tx, ctx, args });
    await notifyNewTodoLinks(tx, ctx.userID, args);
  }),

  createFull: defineMutator(createTodoFullMutatorSchema, async ({ tx, ctx, args }) => {
    await mutators.todos.create.fn({ tx, ctx, args: args.todo });

    if (args.assignment) {
      await todoServerMutators.assign.fn({ tx, ctx, args: args.assignment });
    }

    if (args.timeline_event) {
      await tx.mutate.timeline_event.insert({
        ...args.timeline_event,
        created_at: Date.now(),
      });
    }

    await notifyNewTodoLinks(
      tx,
      ctx.userID,
      args.todo,
      args.assignment?.todo_id === args.todo.id ? args.assignment.user_id : undefined
    );
  }),

  update: defineMutator(updateTodoSchema, async ({ tx, ctx, args }) => {
    const oldTodo = await tx.run(zql.todo.where('id', args.id).one());

    await mutators.todos.update.fn({ tx, ctx, args });

    if (!oldTodo) {
      return;
    }

    const todoTitle = args.title ?? oldTodo.title ?? 'Task';
    await notifyNewTodoLinks(tx, ctx.userID, {
      id: args.id,
      title: todoTitle,
      event_id: args.event_id !== oldTodo.event_id ? args.event_id : undefined,
      amendment_id: args.amendment_id !== oldTodo.amendment_id ? args.amendment_id : undefined,
    });
    const changed = SHARED_TODO_FIELDS.some(
      field => args[field] !== undefined && args[field] !== oldTodo[field]
    );
    if (!changed) return;

    await notifyTodoChange(
      tx,
      ctx.userID,
      oldTodo,
      todoTitle,
      args.status === 'completed' && oldTodo.status !== 'completed'
    );
  }),

  delete: defineMutator(deleteTodoSchema, async ({ tx, ctx, args }) => {
    const [oldTodo, assignments] = await Promise.all([
      tx.run(zql.todo.where('id', args.id).one()),
      tx.run(zql.todo_assignment.where('todo_id', args.id)),
    ]);

    await mutators.todos.delete.fn({ tx, ctx, args });

    if (!oldTodo) {
      return;
    }

    const assigneeIds = assignments
      .map(assignment => assignment.user_id)
      .filter(assigneeId => assigneeId && assigneeId !== ctx.userID);
    if (assigneeIds.length === 0) {
      return;
    }

    const todoTitle = oldTodo.title ?? 'Task';

    if (oldTodo.group_id) {
      const gName = await groupName(tx, oldTodo.group_id);
      for (const assigneeId of assigneeIds) {
        fireNotification('notifyTodoDeleted', {
          senderId: ctx.userID,
          recipientUserId: assigneeId,
          groupId: oldTodo.group_id,
          groupName: gName,
          todoTitle,
        });
      }
      return;
    }

    const senderName = await userName(tx, ctx.userID);
    for (const assigneeId of assigneeIds) {
      fireNotification('notifyStandaloneTodoDeleted', {
        senderId: ctx.userID,
        senderName,
        recipientUserId: assigneeId,
        todoTitle,
      });
    }
  }),

  archive: defineMutator(archiveTodoSchema, async ({ tx, ctx, args }) => {
    await mutators.todos.archive.fn({ tx, ctx, args });
  }),

  unarchive: defineMutator(unarchiveTodoSchema, async ({ tx, ctx, args }) => {
    await mutators.todos.unarchive.fn({ tx, ctx, args });
  }),

  assign: defineMutator(createTodoAssignmentSchema, async ({ tx, ctx, args }) => {
    await mutators.todos.assign.fn({ tx, ctx, args });

    const todo = await tx.run(zql.todo.where('id', args.todo_id).one());
    if (!todo) {
      return;
    }

    const todoTitle = todo.title ?? 'Task';

    if (args.user_id === ctx.userID) {
      if (todo.creator_id && todo.creator_id !== ctx.userID) {
        const senderName = await userName(tx, ctx.userID);
        void afterCommit(`todo-claimed:${args.id}`, () =>
          fireNotification('notifyTodoClaimed', {
            senderId: ctx.userID,
            senderName,
            recipientUserId: todo.creator_id,
            todoId: todo.id,
            todoTitle,
          })
        );
      }
      return;
    }

    if (todo.group_id) {
      const groupId = todo.group_id;
      const gName = await groupName(tx, groupId);
      void afterCommit(`todo-assigned:${args.id}`, () =>
        fireNotification('notifyTodoAssigned', {
          senderId: ctx.userID,
          recipientUserId: args.user_id,
          groupId,
          groupName: gName,
          todoId: todo.id,
          todoTitle,
        })
      );
      return;
    }

    void afterCommit(`todo-assigned:${args.id}`, () =>
      fireNotification('notifyStandaloneTodoAssigned', {
        senderId: ctx.userID,
        recipientUserId: args.user_id,
        todoId: todo.id,
        todoTitle,
        entityType: todo.event_id ? 'event' : todo.amendment_id ? 'amendment' : undefined,
        entityId: todo.event_id ?? todo.amendment_id ?? undefined,
      })
    );
  }),

  unassign: defineMutator(deleteTodoAssignmentSchema, async ({ tx, ctx, args }) => {
    const assignment = await tx.run(zql.todo_assignment.where('id', args.id).one());
    await mutators.todos.unassign.fn({ tx, ctx, args });
    if (!assignment || assignment.user_id === ctx.userID) return;

    const todo = await tx.run(zql.todo.where('id', assignment.todo_id).one());
    if (!todo) return;
    void afterCommit(`todo-unassigned:${args.id}`, () =>
      fireNotification('notifyTodoUnassigned', {
        senderId: ctx.userID,
        recipientUserId: assignment.user_id,
        todoTitle: todo.title ?? 'Task',
      })
    );
  }),

  toggleComplete: defineMutator(toggleCompleteTodoSchema, async ({ tx, ctx, args }) => {
    const existingTodo = await tx.run(zql.todo.where('id', args.id).one());

    await mutators.todos.toggleComplete.fn({ tx, ctx, args });

    if (!existingTodo) {
      return;
    }

    await notifyTodoChange(
      tx,
      ctx.userID,
      existingTodo,
      existingTodo.title ?? 'Task',
      existingTodo.status !== 'completed'
    );
  }),
};
