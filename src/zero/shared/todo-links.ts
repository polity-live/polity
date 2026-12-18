import type { Query } from '@rocicorp/zero';
import { applyAmendmentQueryAccess, applyEventQueryAccess } from '../rbac/query-access';
import type { Schema } from '../schema';

export function withTodoLinks<TRow>(
  query: Query<'todo', Schema, TRow>,
  userID: string | null | undefined
) {
  return query
    .related('event', event => applyEventQueryAccess(event, userID))
    .related('amendment', amendment => applyAmendmentQueryAccess(amendment, userID));
}
