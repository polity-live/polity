import { applyGroupDiscoveryQueryAccess } from '../rbac/query-access';
import { whereAnyOf } from '../shared/query-conditions';
import { defineQuery } from '@rocicorp/zero';
import { z } from 'zod';
import { zql } from '../schema';
import { applyGroupManagerQueryAccess } from '../rbac/query-access';

const ACTIVE_MEMBERSHIP_STATUSES = ['active', 'member', 'admin'];

export const appearanceThemeQueries = {
  catalog: defineQuery(z.object({}), ({ ctx: { userID } }) =>
    // The small literal candidate set avoids a JSON list subquery. Each
    // protected kind retains its separate creator or group-membership gate.
    whereAnyOf(zql.appearance_theme, 'kind', ['builtin', 'personal', 'group'])
      .where(({ and, cmp, exists, or }: any) =>
        and(
          or(cmp('kind', '!=', 'personal'), cmp('created_by_id', userID)),
          or(
            cmp('kind', '!=', 'group'),
            and(
              cmp('current_revision_id', 'IS NOT', null),
              exists('current_revision', (revision: any) => revision.where('status', 'published')),
              exists('group', (group: any) =>
                group.whereExists('memberships', (membership: any) =>
                  whereAnyOf(
                    membership.where('user_id', userID),
                    'status',
                    ACTIVE_MEMBERSHIP_STATUSES
                  )
                )
              )
            )
          )
        )
      )
      .related('group', group => applyGroupDiscoveryQueryAccess(group, userID))
      .related('current_revision')
      .orderBy('name', 'asc')
  ),

  personalEditor: defineQuery(z.object({}), ({ ctx: { userID } }) =>
    zql.appearance_theme
      .where('kind', 'personal')
      .where('created_by_id', userID)
      .related('current_revision')
      .related('revisions', revision => revision.orderBy('version', 'desc'))
      .orderBy('updated_at', 'desc')
  ),

  availableGroupThemes: defineQuery(z.object({}), ({ ctx: { userID } }) =>
    zql.appearance_theme
      .where('kind', 'group')
      .where('current_revision_id', 'IS NOT', null)
      .whereExists('current_revision', revision => revision.where('status', 'published'))
      .whereExists('group', group =>
        group.whereExists('memberships', membership =>
          whereAnyOf(membership.where('user_id', userID), 'status', ACTIVE_MEMBERSHIP_STATUSES)
        )
      )
      .related('group', group => applyGroupDiscoveryQueryAccess(group, userID))
      .related('current_revision')
      .orderBy('name', 'asc')
  ),

  selectedGroupTheme: defineQuery(
    z.object({ themeId: z.string().uuid() }),
    ({ args: { themeId }, ctx: { userID } }) =>
      zql.appearance_theme
        .where('id', themeId)
        .where('current_revision_id', 'IS NOT', null)
        .whereExists('current_revision', revision => revision.where('status', 'published'))
        .where(({ and, cmp, exists, or }: any) =>
          or(
            // Legacy app versions ask for new builtins through this fallback.
            // These published public rows are already exposed by catalog.
            cmp('kind', 'builtin'),
            and(cmp('kind', 'personal'), cmp('created_by_id', userID)),
            and(
              cmp('kind', 'group'),
              exists('group', (group: any) =>
                group.whereExists('memberships', (membership: any) =>
                  whereAnyOf(
                    membership.where('user_id', userID),
                    'status',
                    ACTIVE_MEMBERSHIP_STATUSES
                  )
                )
              )
            )
          )
        )
        .related('group', group => applyGroupDiscoveryQueryAccess(group, userID))
        .related('current_revision')
        .one()
  ),

  groupEditor: defineQuery(
    z.object({ groupId: z.string().uuid() }),
    ({ args: { groupId }, ctx: { userID } }) =>
      zql.appearance_theme
        .where('group_id', groupId)
        .where('kind', 'group')
        .whereExists('group', group =>
          applyGroupManagerQueryAccess(group, userID, 'manage', ['groups', 'groupThemes'])
        )
        .related('group', group => applyGroupDiscoveryQueryAccess(group, userID))
        .related('current_revision')
        .related('revisions', revision => revision.orderBy('version', 'desc'))
        .orderBy('updated_at', 'desc')
  ),
};
