import { applyGroupDiscoveryQueryAccess } from '../rbac/query-access';
import { defineQuery, type ExpressionBuilder, type QueryRowType } from '@rocicorp/zero';
import { z } from 'zod';
import {
  applyGroupManagerQueryAccess,
  applyTodoQueryAccess,
  denyAllRows,
  isAuthenticatedUserId,
} from '../rbac/query-access';
import { type Schema, zql } from '../schema';
import { withTodoLinks } from '../shared/todo-links';
import { virtualPageLimitSchema } from '../virtualization';

const todoStartSchema = z
  .object({
    created_at: z.number().optional(),
    updated_at: z.number().optional(),
    due_date: z.number().optional(),
    archived_at: z.number().optional(),
    id: z.string(),
  })
  .nullable();

const todoArchiveModeSchema = z.enum(['active', 'archived']).default('active');
export const todoActivitySeverityFilterSchema = z.enum(['all', 'normal', 'high']).default('all');

function applyTodoActivityQueryAccess<T>(q: T, userID: string | undefined | null): T {
  if (!isAuthenticatedUserId(userID)) return denyAllRows(q);

  return (q as any).whereExists('todo', (todo: any) =>
    todo.where(({ or, cmp, exists }: any) =>
      or(
        cmp('creator_id', userID),
        exists('assignments', (assignment: any) => assignment.where('user_id', userID)),
        exists('group', (group: any) =>
          applyGroupManagerQueryAccess(group, userID, 'manage', ['groupTodos'])
        )
      )
    )
  ) as T;
}

export const todoQueries = {
  page: defineQuery(
    z.object({
      status: z.enum(['all', 'pending', 'in_progress', 'completed', 'cancelled']).default('all'),
      archive: todoArchiveModeSchema,
      query: z.string().default(''),
      assigneeId: z.string().optional(),
      groupId: z.string().optional(),
      creatorId: z.string().optional(),
      priority: z.string().optional(),
      sort: z.enum(['created', 'updated', 'due']).default('created'),
      limit: virtualPageLimitSchema,
      start: todoStartSchema.default(null),
      dir: z.enum(['forward', 'backward']).default('forward'),
    }),
    ({
      args: {
        status,
        archive,
        query,
        assigneeId,
        groupId,
        creatorId,
        priority,
        sort,
        limit,
        start,
        dir,
      },
      ctx: { userID },
    }) => {
      const direction = dir === 'forward' ? 'desc' : 'asc';
      let q: any = withTodoLinks(applyTodoQueryAccess(zql.todo, userID), userID)
        .where(({ cmp }) =>
          archive === 'archived' ? cmp('archived_at', '>', 0) : cmp('archived_at', 'IS', null)
        )
        .where(({ or, cmp, exists }: any) =>
          or(
            cmp('creator_id', userID),
            exists('assignments', (assignment: any) => assignment.where('user_id', userID))
          )
        )
        .related('creator')
        .related('assignments', (assignment: any) => assignment.related('user'))
        .related('group', group => applyGroupDiscoveryQueryAccess(group, userID));

      if (status !== 'all') q = q.where('status', status);
      if (assigneeId)
        q = q.whereExists('assignments', (assignment: any) =>
          assignment.where('user_id', assigneeId)
        );
      if (groupId) q = q.where('group_id', groupId);
      if (creatorId) q = q.where('creator_id', creatorId);
      if (priority) q = q.where('priority', priority);
      const normalizedQuery = query.trim();
      if (normalizedQuery) {
        const pattern = `%${normalizedQuery}%`;
        q = q.where(({ or, cmp, exists }: ExpressionBuilder<'todo', Schema>) =>
          or(
            cmp('title', 'ILIKE', pattern),
            exists('search_documents', document =>
              document.where('id', 'LIKE', 'todo:%').where('summary', 'ILIKE', pattern)
            )
          )
        );
      }
      const sortField =
        archive === 'archived'
          ? 'archived_at'
          : sort === 'updated'
            ? 'updated_at'
            : sort === 'due'
              ? 'due_date'
              : 'created_at';
      q = q.orderBy(sortField, direction).orderBy('id', direction);
      if (start) q = q.start(start, { inclusive: false });
      return q.limit(limit);
    }
  ),

  // Todos created by or assigned to the current user
  byUser: defineQuery(z.object({}), ({ ctx: { userID } }) =>
    applyTodoQueryAccess(zql.todo, userID)
      .where('archived_at', 'IS', null)
      .where('creator_id', userID)
      .orderBy('created_at', 'desc')
  ),

  // Todos for a specific group
  byGroup: defineQuery(
    z.object({ group_id: z.string() }),
    ({ args: { group_id }, ctx: { userID } }) =>
      applyTodoQueryAccess(zql.todo, userID)
        .where('archived_at', 'IS', null)
        .where('group_id', group_id)
        .orderBy('created_at', 'desc')
  ),

  // Single todo by ID
  byId: defineQuery(z.object({ id: z.string() }), ({ args: { id }, ctx: { userID } }) =>
    applyTodoQueryAccess(zql.todo.where('id', id), userID).one()
  ),

  // Assignments for a todo
  assignments: defineQuery(
    z.object({ todo_id: z.string() }),
    ({ args: { todo_id }, ctx: { userID } }) =>
      zql.todo_assignment
        .where('todo_id', todo_id)
        .whereExists('todo', todo => applyTodoQueryAccess(todo, userID))
        .related('user')
  ),

  activities: defineQuery(
    z.object({ todo_id: z.string(), severity: todoActivitySeverityFilterSchema }),
    ({ args: { todo_id, severity }, ctx: { userID } }) => {
      const activityQuery = applyTodoActivityQueryAccess(
        zql.todo_activity.where('todo_id', todo_id),
        userID
      );
      const filteredQuery =
        severity === 'all' ? activityQuery : activityQuery.where('severity', severity);
      return filteredQuery
        .related('actor')
        .related('subject_user')
        .orderBy('created_at', 'desc')
        .orderBy('id', 'desc');
    }
  ),

  // Single todo by ID with full relations
  byIdWithRelations: defineQuery(
    z.object({ id: z.string() }),
    ({ args: { id }, ctx: { userID } }) =>
      withTodoLinks(applyTodoQueryAccess(zql.todo, userID), userID)
        .where('id', id)
        .related('creator')
        .related('assignments', q => q.related('user'))
        .related('group', group => applyGroupDiscoveryQueryAccess(group, userID))
        .related('threads', thread =>
          thread.related('user').related('comments', comment =>
            comment
              .related('user')
              .related('votes', vote => vote.where('user_id', userID ?? '__anon__').related('user'))
              .related('replies', reply =>
                reply
                  .related('user')
                  .related('votes', vote =>
                    vote.where('user_id', userID ?? '__anon__').related('user')
                  )
                  .related('replies', nestedReply =>
                    nestedReply
                      .related('user')
                      .related('votes', vote =>
                        vote.where('user_id', userID ?? '__anon__').related('user')
                      )
                  )
              )
          )
        )
        .one()
  ),

  // All todos with full relations (for client-side user filtering)
  allWithRelations: defineQuery(
    z.object({ archive: todoArchiveModeSchema }),
    ({ args: { archive }, ctx: { userID } }) =>
      withTodoLinks(applyTodoQueryAccess(zql.todo, userID), userID)
        .where(({ cmp }) =>
          archive === 'archived' ? cmp('archived_at', '>', 0) : cmp('archived_at', 'IS', null)
        )
        .related('creator')
        .related('assignments', q => q.related('user'))
        .related('group', group => applyGroupDiscoveryQueryAccess(group, userID))
        .orderBy(archive === 'archived' ? 'archived_at' : 'created_at', 'desc')
  ),

  // Todos by group with full relations
  byGroupWithRelations: defineQuery(
    z.object({ group_id: z.string(), archive: todoArchiveModeSchema }),
    ({ args: { group_id, archive }, ctx: { userID } }) =>
      withTodoLinks(applyTodoQueryAccess(zql.todo, userID), userID)
        .where(({ cmp }) =>
          archive === 'archived' ? cmp('archived_at', '>', 0) : cmp('archived_at', 'IS', null)
        )
        .where('group_id', group_id)
        .related('creator')
        .related('assignments', q => q.related('user'))
        .related('group', group => applyGroupDiscoveryQueryAccess(group, userID))
        .orderBy(archive === 'archived' ? 'archived_at' : 'created_at', 'desc')
  ),

  byGroupWithAssignments: defineQuery(
    z.object({ group_id: z.string() }),
    ({ args: { group_id }, ctx: { userID } }) =>
      applyTodoQueryAccess(zql.todo, userID)
        .where('archived_at', 'IS', null)
        .where('group_id', group_id)
        .related('assignments', q => q.related('user'))
  ),
};

// ── Query Row Types ─────────────────────────────────────────────────
export type TodoRow = QueryRowType<typeof todoQueries.byId>;
export type TodoWithRelationsRow = QueryRowType<typeof todoQueries.allWithRelations>;
export type TodoByIdWithRelationsRow = QueryRowType<typeof todoQueries.byIdWithRelations>;
export type TodoByGroupWithRelationsRow = QueryRowType<typeof todoQueries.byGroupWithRelations>;
export type TodoByGroupWithAssignmentsRow = QueryRowType<typeof todoQueries.byGroupWithAssignments>;
export type TodoAssignmentRow = QueryRowType<typeof todoQueries.assignments>;
export type TodoActivityRow = QueryRowType<typeof todoQueries.activities>;
export type TodoPageRow = QueryRowType<typeof todoQueries.page>;
