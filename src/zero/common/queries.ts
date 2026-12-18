import { applyGroupDiscoveryQueryAccess } from '../rbac/query-access';
import { whereAnyOf } from '../shared/query-conditions';
import { withTodoLinks } from '../shared/todo-links';
import { defineQuery, type QueryRowType } from '@rocicorp/zero';
import { z } from 'zod';
import {
  applyAgendaItemQueryAccess,
  applyAmendmentQueryAccess,
  applyBlogQueryAccess,
  applyDocumentQueryAccess,
  applyElectionQueryAccess,
  applyEventManagerQueryAccess,
  applyEventParticipantOrManagerQueryAccess,
  applyEventQueryAccess,
  applyGroupMembershipSelfOrManagerQueryAccess,
  applyGroupQueryAccess,
  applyTodoQueryAccess,
  applyStatementQueryAccess,
  applyUserQueryAccess,
  isAuthenticatedUserId,
  requireQueryUser,
  requireRequestedViewer,
} from '../rbac/query-access';
import { zql } from '../schema';
import { virtualPageLimitSchema } from '../virtualization';

function applySubscriberQueryAccess<T>(q: T, userID: string | undefined | null): T {
  const query = q as any;

  return query.where(({ or, cmp, exists }: any) =>
    or(
      isAuthenticatedUserId(userID)
        ? cmp('subscriber_id', userID)
        : cmp('subscriber_id', '__anon__'),
      // Each target is already correlated to this subscriber's foreign key.
      exists('user', (user: any) => applyUserQueryAccess(user, userID), { flip: false }),
      exists('group', (group: any) => applyGroupQueryAccess(group, userID, true), { flip: false }),
      exists('amendment', (amendment: any) => applyAmendmentQueryAccess(amendment, userID), {
        flip: false,
      }),
      exists('event', (event: any) => applyEventQueryAccess(event, userID), { flip: false }),
      exists('blog', (blog: any) => applyBlogQueryAccess(blog, userID, true), { flip: false })
    )
  ) as T;
}

function applyLinkQueryAccess<T>(q: T, userID: string | undefined | null): T {
  const query = q as any;

  return query.where(({ or, cmp, exists }: any) =>
    or(
      isAuthenticatedUserId(userID) ? cmp('user_id', userID) : cmp('user_id', '__anon__'),
      exists('user', (user: any) => applyUserQueryAccess(user, userID), { flip: false }),
      exists('group', (group: any) => applyGroupQueryAccess(group, userID, true), { flip: false }),
      exists('event', (event: any) => applyEventQueryAccess(event, userID), { flip: false })
    )
  ) as T;
}

function applyTimelineEventAccess<T>(q: T, userID: string | undefined | null, now: number): T {
  const query = q as any;
  const plan = { flip: false };

  return query.where(({ and, or, cmp, exists }: any) =>
    or(
      exists('todo', (todo: any) => applyTodoQueryAccess(todo, userID, true), plan),
      and(
        cmp('todo_id', 'IS', null),
        or(cmp('content_type', 'IS', null), cmp('content_type', '!=', 'todo')),
        or(cmp('entity_type', 'IS', null), cmp('entity_type', '!=', 'todo')),
        or(
          isAuthenticatedUserId(userID) ? cmp('actor_id', userID) : cmp('actor_id', '__anon__'),
          isAuthenticatedUserId(userID) ? cmp('user_id', userID) : cmp('user_id', '__anon__'),
          exists('user', (user: any) => applyUserQueryAccess(user, userID), plan),
          exists('group', (group: any) => applyGroupQueryAccess(group, userID, true), plan),
          exists(
            'amendment',
            (amendment: any) => applyAmendmentQueryAccess(amendment, userID),
            plan
          ),
          exists('event', (event: any) => applyEventQueryAccess(event, userID), plan),
          exists('blog', (blog: any) => applyBlogQueryAccess(blog, userID, true), plan),
          exists(
            'statement',
            (statement: any) => applyStatementQueryAccess(statement, userID, now, true),
            plan
          ),
          exists('election', (election: any) => applyElectionQueryAccess(election, userID), plan)
        )
      )
    )
  ) as T;
}

const timelineFeedFilters = z.object({
  contentTypes: z.array(z.string()).default([]),
  dateBounds: z.object({ start: z.number(), end: z.number() }).optional(),
});

function applyTimelineFeedFilters(
  query: typeof zql.timeline_event,
  { contentTypes, dateBounds }: z.infer<typeof timelineFeedFilters>
) {
  const filtered =
    contentTypes.length > 0 ? whereAnyOf(query, 'content_type', contentTypes) : query;
  if (!dateBounds) return filtered;

  return filtered.where(({ and, or, cmp, exists }) =>
    or(
      exists('event', event =>
        event.where('start_date', '>=', dateBounds.start).where('start_date', '<=', dateBounds.end)
      ),
      and(
        or(
          cmp('event_id', 'IS', null),
          exists('event', event => event.where('start_date', 'IS', null))
        ),
        cmp('created_at', '>=', dateBounds.start),
        cmp('created_at', '<=', dateBounds.end)
      )
    )
  );
}

export const commonQueries = {
  viewerSubscriptions: defineQuery(
    z.object({ user_id: z.string().optional() }),
    ({ args, ctx: { userID } }) => {
      const subscriptions = requireQueryUser(zql.subscriber, userID, 'subscriber_id');
      return args.user_id ? subscriptions.where('user_id', args.user_id) : subscriptions;
    }
  ),

  // Subscribers for an entity
  subscribers: defineQuery(
    z.object({
      user_id: z.string().optional(),
      group_id: z.string().optional(),
      amendment_id: z.string().optional(),
      event_id: z.string().optional(),
      blog_id: z.string().optional(),
    }),
    ({ args, ctx: { userID } }) => {
      let q = applySubscriberQueryAccess(zql.subscriber, userID);
      if (args.user_id) q = q.where('user_id', args.user_id);
      if (args.group_id) q = q.where('group_id', args.group_id);
      if (args.amendment_id) q = q.where('amendment_id', args.amendment_id);
      if (args.event_id) q = q.where('event_id', args.event_id);
      if (args.blog_id) q = q.where('blog_id', args.blog_id);
      return q.orderBy('created_at', 'desc');
    }
  ),

  // Subscribers for a user with related user objects
  subscribersForUser: defineQuery(
    z.object({ userId: z.string() }),
    ({ args: { userId }, ctx: { userID } }) =>
      zql.subscriber
        .where('user_id', userId)
        .where('user_id', userID)
        .related('subscriber_user')
        .related('user')
        .orderBy('created_at', 'desc')
  ),

  // All canonical hashtags (for typeahead)
  allHashtags: defineQuery(z.object({}), () => zql.hashtag.orderBy('tag', 'asc')),

  // Canonical hashtags with their accessible usages, used to rank onboarding suggestions.
  onboardingHashtagUsage: defineQuery(
    z.object({ now: z.number() }),
    ({ args: { now }, ctx: { userID } }) =>
      zql.hashtag
        .related('user_hashtags', links =>
          links.whereExists('user', user => applyUserQueryAccess(user, userID), { flip: false })
        )
        .related('group_hashtags', links =>
          links.whereExists('group', group => applyGroupQueryAccess(group, userID, true), {
            flip: false,
          })
        )
        .related('amendment_hashtags', links =>
          links.whereExists(
            'amendment',
            amendment => applyAmendmentQueryAccess(amendment, userID),
            { flip: false }
          )
        )
        .related('event_hashtags', links =>
          links.whereExists('event', event => applyEventQueryAccess(event, userID), { flip: false })
        )
        .related('blog_hashtags', links =>
          links.whereExists('blog', blog => applyBlogQueryAccess(blog, userID, true), {
            flip: false,
          })
        )
        .related('statement_hashtags', links =>
          links.whereExists(
            'statement',
            statement => applyStatementQueryAccess(statement, userID, now, true),
            { flip: false }
          )
        )
        .orderBy('tag', 'asc')
  ),

  // Hashtags for a user (via junction)
  userHashtags: defineQuery(
    z.object({ user_id: z.string() }),
    ({ args: { user_id }, ctx: { userID } }) =>
      zql.user_hashtag
        .where('user_id', user_id)
        .whereExists('user', user => applyUserQueryAccess(user, userID), { flip: false })
        .related('hashtag')
        .orderBy('created_at', 'desc')
  ),

  // Hashtags for a group (via junction)
  groupHashtags: defineQuery(
    z.object({ group_id: z.string() }),
    ({ args: { group_id }, ctx: { userID } }) =>
      zql.group_hashtag
        .where('group_id', group_id)
        .whereExists('group', group => applyGroupQueryAccess(group, userID, true), { flip: false })
        .related('hashtag')
        .orderBy('created_at', 'desc')
  ),

  // Hashtags for an amendment (via junction)
  amendmentHashtags: defineQuery(
    z.object({ amendment_id: z.string() }),
    ({ args: { amendment_id }, ctx: { userID } }) =>
      zql.amendment_hashtag
        .where('amendment_id', amendment_id)
        .whereExists('amendment', amendment => applyAmendmentQueryAccess(amendment, userID), {
          flip: false,
        })
        .related('hashtag')
        .orderBy('created_at', 'desc')
  ),

  // Hashtags for an event (via junction)
  eventHashtags: defineQuery(
    z.object({ event_id: z.string() }),
    ({ args: { event_id }, ctx: { userID } }) =>
      zql.event_hashtag
        .where('event_id', event_id)
        .whereExists('event', event => applyEventQueryAccess(event, userID), { flip: false })
        .related('hashtag')
        .orderBy('created_at', 'desc')
  ),

  // Hashtags for a blog (via junction)
  blogHashtags: defineQuery(
    z.object({ blog_id: z.string() }),
    ({ args: { blog_id }, ctx: { userID } }) =>
      zql.blog_hashtag
        .where('blog_id', blog_id)
        .whereExists('blog', blog => applyBlogQueryAccess(blog, userID, true), { flip: false })
        .related('hashtag')
        .orderBy('created_at', 'desc')
  ),

  // Hashtags for a statement (via junction)
  statementHashtags: defineQuery(
    z.object({ statement_id: z.string(), now: z.number() }),
    ({ args: { statement_id, now }, ctx: { userID } }) =>
      zql.statement_hashtag
        .where('statement_id', statement_id)
        .whereExists(
          'statement',
          statement => applyStatementQueryAccess(statement, userID, now, true),
          { flip: false }
        )
        .related('hashtag')
        .orderBy('created_at', 'desc')
  ),

  // Links for a group or user
  links: defineQuery(
    z.object({
      group_id: z.string().optional(),
      user_id: z.string().optional(),
    }),
    ({ args, ctx: { userID } }) => {
      let q = applyLinkQueryAccess(zql.link, userID);
      if (args.group_id) q = q.where('group_id', args.group_id);
      if (args.user_id) q = q.where('user_id', args.user_id);
      return q.orderBy('created_at', 'desc');
    }
  ),

  // Timeline events for a specific entity
  timelineByEntity: defineQuery(
    z.object({ entity_type: z.string(), entity_id: z.string(), now: z.number() }),
    ({ args: { entity_type, entity_id, now }, ctx: { userID } }) =>
      applyTimelineEventAccess(zql.timeline_event, userID, now)
        .where('entity_type', entity_type)
        .where('entity_id', entity_id)
        .orderBy('created_at', 'desc')
  ),

  timelineFeedPage: defineQuery(
    z.object({
      entityIds: z.array(z.string()).default([]),
      ...timelineFeedFilters.shape,
      now: z.number(),
      limit: virtualPageLimitSchema,
      start: z.object({ id: z.string(), created_at: z.number() }).nullable().default(null),
      dir: z.enum(['forward', 'backward']).default('forward'),
    }),
    ({ args: { entityIds, now, limit, start, dir, ...filters }, ctx: { userID } }) => {
      // Page in timeline order, checking access through each candidate's indexed
      // entity relationships instead of enumerating every access join direction.
      let q = applyTimelineFeedFilters(
        applyTimelineEventAccess(zql.timeline_event, userID, now),
        filters
      );
      if (entityIds.length > 0) q = whereAnyOf(q, 'entity_id', entityIds);
      const direction = dir === 'backward' ? 'asc' : 'desc';
      q = q.orderBy('created_at', direction).orderBy('id', direction);
      if (start) q = q.start(start, { inclusive: false });
      return q
        .related('actor')
        .related('user', user => user.related('user_hashtags', h => h.related('hashtag')))
        .related('group', group => applyGroupDiscoveryQueryAccess(group, userID))
        .related('event', event =>
          event
            .related('event_hashtags', h => h.related('hashtag'))
            .related('participants', participant =>
              applyEventParticipantOrManagerQueryAccess(participant, userID)
            )
        )
        .related('amendment', amendment =>
          amendment.related('amendment_hashtags', h => h.related('hashtag'))
        )
        .related('blog', blog => blog.related('blog_hashtags', h => h.related('hashtag')))
        .related('todo', todo => withTodoLinks(applyTodoQueryAccess(todo, userID, true), userID))
        .related('statement', statement => statement.related('user'))
        .related('election', election =>
          election.related('agenda_item', item => item.related('event'))
        )
        .limit(limit);
    }
  ),

  timelineFeedById: defineQuery(
    z.object({ id: z.string(), now: z.number(), ...timelineFeedFilters.shape }),
    ({ args: { id, now, ...filters }, ctx: { userID } }) =>
      applyTimelineFeedFilters(applyTimelineEventAccess(zql.timeline_event, userID, now), filters)
        .where('id', id)
        .related('actor')
        .related('user')
        .related('group', group => applyGroupDiscoveryQueryAccess(group, userID))
        .related('event')
        .related('amendment')
        .related('blog')
        .related('todo', todo => withTodoLinks(applyTodoQueryAccess(todo, userID, true), userID))
        .related('statement')
        .related('election')
        .one()
  ),

  // Reactions for an entity
  reactions: defineQuery(
    z.object({ entity_id: z.string(), entity_type: z.string(), now: z.number() }),
    ({ args: { entity_id, entity_type, now }, ctx: { userID } }) =>
      zql.reaction
        .where('entity_id', entity_id)
        .where('entity_type', entity_type)
        .where(({ or, cmp, exists }: any) =>
          or(
            isAuthenticatedUserId(userID) ? cmp('user_id', userID) : cmp('user_id', '__anon__'),
            exists('timeline_event', (event: any) => applyTimelineEventAccess(event, userID, now), {
              flip: false,
            })
          )
        )
        .orderBy('created_at', 'desc')
  ),

  // User subscriptions with basic related entities
  userSubscriptions: defineQuery(
    z.object({ subscriber_id: z.string() }),
    ({ args: { subscriber_id }, ctx: { userID } }) =>
      zql.subscriber
        .where('subscriber_id', subscriber_id)
        .where('subscriber_id', userID)
        .related('user')
        .related('group', group => applyGroupDiscoveryQueryAccess(group, userID))
        .related('amendment', amendment => applyAmendmentQueryAccess(amendment, userID))
        .related('event', event => applyEventQueryAccess(event, userID).related('creator'))
        .related('blog', blog => applyBlogQueryAccess(blog, userID, true))
  ),

  // User subscriptions with deep related entities for timeline
  userSubscriptionsForTimeline: defineQuery(
    z.object({ subscriber_id: z.string() }),
    ({ args: { subscriber_id }, ctx: { userID } }) =>
      zql.subscriber
        .where('subscriber_id', subscriber_id)
        .where('subscriber_id', userID)
        .related('user')
        .related('group', q =>
          applyGroupDiscoveryQueryAccess(q, userID)
            .related('group_hashtags', q => q.related('hashtag'))
            .related('events', event => applyEventQueryAccess(event, userID))
            .related('amendments', amendment => applyAmendmentQueryAccess(amendment, userID))
        )
        .related('amendment')
        .related('event', q => q.related('creator'))
        .related('blog')
  ),

  subscriptionPage: defineQuery(
    z.object({
      subscriberId: z.string(),
      limit: virtualPageLimitSchema,
      start: z.object({ id: z.string(), created_at: z.number() }).nullable().default(null),
      dir: z.enum(['forward', 'backward']).default('forward'),
    }),
    ({ args: { subscriberId, limit, start, dir }, ctx: { userID } }) => {
      const direction = dir === 'backward' ? 'asc' : 'desc';
      let q = requireRequestedViewer(zql.subscriber, subscriberId, userID, 'subscriber_id')
        .orderBy('created_at', direction)
        .orderBy('id', direction);
      if (start) q = q.start(start, { inclusive: false });
      return q
        .related('user')
        .related('group', group => applyGroupDiscoveryQueryAccess(group, userID))
        .related('amendment')
        .related('event')
        .related('blog')
        .limit(limit);
    }
  ),

  subscriptionById: defineQuery(z.object({ id: z.string() }), ({ args: { id }, ctx: { userID } }) =>
    zql.subscriber
      .where('id', id)
      .where('subscriber_id', userID)
      .related('user')
      .related('group', group => applyGroupDiscoveryQueryAccess(group, userID))
      .related('amendment')
      .related('event')
      .related('blog')
      .one()
  ),

  // Entity subscribers (users subscribed to a user/entity)
  userSubscribers: defineQuery(
    z.object({ user_id: z.string() }),
    ({ args: { user_id }, ctx: { userID } }) =>
      zql.subscriber.where('user_id', user_id).where('user_id', userID).related('subscriber_user')
  ),

  // Timeline events by entity IDs with deep relations
  timelineEventsByEntityIds: defineQuery(
    z.object({ entity_ids: z.array(z.string()), now: z.number() }),
    ({ args: { entity_ids, now }, ctx: { userID } }) =>
      whereAnyOf(applyTimelineEventAccess(zql.timeline_event, userID, now), 'entity_id', entity_ids)
        .related('actor')
        .related('user', q =>
          q
            .related('user_hashtags', q => q.related('hashtag'))
            .related('group_memberships', q =>
              applyGroupMembershipSelfOrManagerQueryAccess(q, userID)
            )
            .related('amendment_collaborations', q =>
              q
                .where('user_id', isAuthenticatedUserId(userID) ? userID : '__anon__')
                .whereExists('amendment', amendment => applyAmendmentQueryAccess(amendment, userID))
            )
        )
        .related('group', group => applyGroupDiscoveryQueryAccess(group, userID))
        .related('amendment', q =>
          q
            .related('documents', q => applyDocumentQueryAccess(q, userID))
            .related('amendment_hashtags', q => q.related('hashtag'))
            .related('collaborators', q =>
              q.where('user_id', isAuthenticatedUserId(userID) ? userID : '__anon__')
            )
            .related('support_votes', q =>
              q.where('user_id', isAuthenticatedUserId(userID) ? userID : '__anon__')
            )
            .related('change_requests', q =>
              q.where('user_id', isAuthenticatedUserId(userID) ? userID : '__anon__')
            )
        )
        .related('event', q =>
          q
            .related('creator')
            .related('event_hashtags', q => q.related('hashtag'))
            .related('participants', q => applyEventParticipantOrManagerQueryAccess(q, userID))
            .related('roles', q =>
              q
                .whereExists('event', event => applyEventManagerQueryAccess(event, userID))
                .related('holders')
            )
            .related('agenda_items', q =>
              applyAgendaItemQueryAccess(q, userID)
                .related('election', election => applyElectionQueryAccess(election, userID))
                .related('amendment', amendment => applyAmendmentQueryAccess(amendment, userID))
            )
        )
        .related('blog', q => q.related('blog_hashtags', q => q.related('hashtag')))
        .related('todo', q =>
          withTodoLinks(applyTodoQueryAccess(q, userID, true), userID)
            .related('group', group => applyGroupDiscoveryQueryAccess(group, userID))
            .related('creator')
        )
        .related('statement', q => q.related('user'))
        .related('election', q => q.related('agenda_item', q => q.related('event')))
  ),

  // Timeline events by content types with basic relations
  timelineEventsByContentTypes: defineQuery(
    z.object({ content_types: z.array(z.string()), limit: z.number(), now: z.number() }),
    ({ args: { content_types, limit, now }, ctx: { userID } }) =>
      whereAnyOf(
        applyTimelineEventAccess(zql.timeline_event, userID, now),
        'content_type',
        content_types
      )
        .related('actor')
        .related('group', group => applyGroupDiscoveryQueryAccess(group, userID))
        .related('event')
        .related('todo', q => withTodoLinks(applyTodoQueryAccess(q, userID, true), userID))
        .limit(limit)
  ),
};

export type LinkRow = QueryRowType<typeof commonQueries.links>;
export type TimelineEventByEntityRow = QueryRowType<typeof commonQueries.timelineByEntity>;
export type TimelineEventsByEntityIdsRow = QueryRowType<
  typeof commonQueries.timelineEventsByEntityIds
>;
export type ReactionRow = QueryRowType<typeof commonQueries.reactions>;
export type SubscriberRow = QueryRowType<typeof commonQueries.subscribers>;
export type SubscriptionPageRow = QueryRowType<typeof commonQueries.subscriptionPage>;
export type TimelineFeedPageRow = QueryRowType<typeof commonQueries.timelineFeedPage>;
export type UserSubscriptionRow = QueryRowType<typeof commonQueries.userSubscriptions>;
export type UserHashtagRow = QueryRowType<typeof commonQueries.userHashtags>;
export type TimelineEventsByContentTypeRow = QueryRowType<
  typeof commonQueries.timelineEventsByContentTypes
>;
