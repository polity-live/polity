/**
 * Shared helpers for server-side mutator overrides.
 * Provides DB lookup functions used across domain server-mutators.
 */
import { type Transaction } from '@rocicorp/zero';
import { zql, type Schema } from './schema';
import { requireAuthenticated } from './rbac/authorize';
import { blogSupportChoice } from './blogs/support-votes';
import { amendmentSupportChoice } from './amendments/support-votes';
import { latestSupportVotesByUser } from './votes/support-votes';
import { calculateAgendaEndTime } from './agendas/agenda-times';
import {
  computeDistinctEventParticipantCount,
  computeDistinctGroupMemberCount,
  computeDistinctSignedUpGroupMemberCount,
} from './offline-roster-helpers';

type ZeroTransaction = Transaction<Schema>;

export const ACTIVE_GROUP_STATUSES = new Set(['active', 'member', 'admin']);
export const ACTIVE_GROUP_GUEST_STATUSES = new Set(['active']);
export const ACTIVE_EVENT_STATUSES = new Set(['active', 'confirmed', 'member', 'admin']);
const ACTIVE_COLLABORATOR_STATUSES = new Set(['collaborator', 'member', 'admin']);

function isOpenChangeRequest(status: string | null | undefined) {
  return !status || status === 'open';
}

export function isActiveGroupStatus(status: string | null | undefined) {
  return ACTIVE_GROUP_STATUSES.has(status ?? '');
}

export function isActiveEventStatus(status: string | null | undefined) {
  return ACTIVE_EVENT_STATUSES.has(status ?? '');
}

export function isActiveGroupGuestStatus(status: string | null | undefined) {
  return ACTIVE_GROUP_GUEST_STATUSES.has(status ?? '');
}

/**
 * Throws if the user has a voting PIN and has not verified it within the last
 * `maxAgeMs` milliseconds (default: 120 seconds).  If the user has no PIN set
 * the check passes — enforcement only applies to users who opted in to a PIN.
 */
export async function requireRecentVotingPasswordVerification(
  tx: ZeroTransaction,
  userId: string,
  maxAgeMs = 120_000
): Promise<void> {
  requireAuthenticated(tx, { userID: userId });
  const record = await tx.run(zql.voting_password.where('user_id', userId).one());
  if (!record) return; // No PIN configured — no enforcement required.
  const verifiedAt = record.last_verified_at;
  if (!verifiedAt || Date.now() - verifiedAt > maxAgeMs) {
    throw new Error('Please verify your voting PIN before casting a vote.');
  }
}

export async function isOwnedAppTutorialAgendaItem(
  tx: ZeroTransaction,
  agendaItemId: string | null | undefined,
  userId: string
): Promise<boolean> {
  if (!agendaItemId) return false;
  const agendaItem = await tx.run(zql.agenda_item.where('id', agendaItemId).one());
  if (!agendaItem?.event_id) return false;
  const event = await tx.run(zql.event.where('id', agendaItem.event_id).one());
  if (!event?.tutorial_run_id) return false;
  const run = await tx.run(
    zql.app_tutorial_run.where('id', event.tutorial_run_id).where('user_id', userId).one()
  );
  return Boolean(run && (run.status === 'active' || run.status === 'paused'));
}

/**
 * Throws unless the user has configured a voting PIN and verified it recently.
 * Use this for sensitive non-vote actions that must always require a PIN.
 */
export async function requireConfiguredRecentVotingPasswordVerification(
  tx: ZeroTransaction,
  userId: string,
  maxAgeMs = 120_000
): Promise<void> {
  requireAuthenticated(tx, { userID: userId });
  const record = await tx.run(zql.voting_password.where('user_id', userId).one());
  if (!record) {
    throw new Error('Please set your voting PIN before changing your candidacy.');
  }
  const verifiedAt = record.last_verified_at;
  if (!verifiedAt || Date.now() - verifiedAt > maxAgeMs) {
    throw new Error('Please verify your voting PIN before changing your candidacy.');
  }
}

/** Read group name by id. */
export async function groupName(tx: Transaction<Schema>, groupId: string): Promise<string> {
  const g = await tx.run(zql.group.where('id', groupId).one());
  return g?.name ?? 'Group';
}

/** Read event title by id. */
export async function eventTitle(tx: Transaction<Schema>, eventId: string): Promise<string> {
  const e = await tx.run(zql.event.where('id', eventId).one());
  return e?.title ?? 'Event';
}

/** Read amendment title by id. */
export async function amendmentTitle(
  tx: Transaction<Schema>,
  amendmentId: string
): Promise<string> {
  const a = await tx.run(zql.amendment.where('id', amendmentId).one());
  return a?.title ?? 'Amendment';
}

/** Read blog title by id. */
export async function blogTitle(tx: Transaction<Schema>, blogId: string): Promise<string> {
  const b = await tx.run(zql.blog.where('id', blogId).one());
  return b?.title ?? 'Blog';
}

/** Read user display name. */
export async function userName(tx: Transaction<Schema>, userId: string): Promise<string> {
  const u = await tx.run(zql.user.where('id', userId).one());
  return (
    [u?.first_name, u?.last_name].filter(Boolean).join(' ') || u?.email?.split('@')[0] || 'A user'
  );
}

/** Read role by id. */
export async function roleName(
  tx: Transaction<Schema>,
  roleId: string
): Promise<{
  name: string;
  groupId: string | null;
  eventId: string | null;
  amendmentId: string | null;
  blogId: string | null;
}> {
  const r = await tx.run(zql.role.where('id', roleId).one());
  return {
    name: r?.name ?? 'Role',
    groupId: r?.group_id ?? null,
    eventId: r?.event_id ?? null,
    amendmentId: r?.amendment_id ?? null,
    blogId: r?.blog_id ?? null,
  };
}

async function ensureConversationParticipant(
  tx: ZeroTransaction,
  conversationId: string,
  userId: string
): Promise<void> {
  const existingParticipant = await tx.run(
    zql.conversation_participant
      .where('conversation_id', conversationId)
      .where('user_id', userId)
      .one()
  );

  if (existingParticipant) {
    if (existingParticipant.left_at) {
      await tx.mutate.conversation_participant.update({
        id: existingParticipant.id,
        left_at: null,
      });
    }
    return;
  }

  const now = Date.now();

  await tx.mutate.conversation_participant.insert({
    id: crypto.randomUUID(),
    conversation_id: conversationId,
    user_id: userId,
    joined_at: now,
    last_read_at: now,
    left_at: null,
  });
}

async function removeConversationParticipant(
  tx: ZeroTransaction,
  conversationId: string,
  userId: string
): Promise<void> {
  const existingParticipant = await tx.run(
    zql.conversation_participant
      .where('conversation_id', conversationId)
      .where('user_id', userId)
      .one()
  );

  if (!existingParticipant) {
    return;
  }

  await tx.mutate.conversation_participant.delete({ id: existingParticipant.id });
}

export async function ensureGroupConversation(
  tx: ZeroTransaction,
  args: {
    groupId: string;
    name?: string | null;
    requestedById: string;
    createdAt?: number;
  }
): Promise<string> {
  const existingConversation = await tx.run(
    zql.conversation.where('group_id', args.groupId).where('type', 'group').one()
  );

  if (existingConversation) {
    return existingConversation.id;
  }

  const now = args.createdAt ?? Date.now();
  const conversationId = crypto.randomUUID();

  await tx.mutate.conversation.insert({
    id: conversationId,
    type: 'group',
    name: args.name?.trim() || 'Group Chat',
    status: 'accepted',
    pinned: false,
    last_message_at: now,
    assistant_for_user_id: null,
    group_id: args.groupId,
    event_id: null,
    requested_by_id: args.requestedById,
    created_at: now,
  });

  return conversationId;
}

export async function ensureEventConversation(
  tx: ZeroTransaction,
  args: {
    eventId: string;
    name?: string | null;
    requestedById: string;
    createdAt?: number;
  }
): Promise<string> {
  const existingConversation = await tx.run(
    zql.conversation.where('event_id', args.eventId).where('type', 'event').one()
  );

  if (existingConversation) {
    return existingConversation.id;
  }

  const now = args.createdAt ?? Date.now();
  const conversationId = crypto.randomUUID();

  await tx.mutate.conversation.insert({
    id: conversationId,
    type: 'event',
    name: args.name?.trim() || 'Event Chat',
    status: 'accepted',
    pinned: false,
    last_message_at: now,
    assistant_for_user_id: null,
    group_id: null,
    event_id: args.eventId,
    requested_by_id: args.requestedById,
    created_at: now,
  });

  return conversationId;
}

export async function syncUserWithGroupConversation(
  tx: ZeroTransaction,
  args: {
    groupId: string;
    userId: string;
  }
): Promise<void> {
  const conversation = await tx.run(
    zql.conversation.where('group_id', args.groupId).where('type', 'group').one()
  );

  if (!conversation) {
    return;
  }

  const memberships = await tx.run(
    zql.group_membership.where('group_id', args.groupId).where('user_id', args.userId)
  );
  const guestAccesses = await tx.run(
    zql.group_guest_access.where('group_id', args.groupId).where('user_id', args.userId)
  );
  const shouldParticipate =
    memberships.some(membership => isActiveGroupStatus(membership.status)) ||
    guestAccesses.some(guestAccess => isActiveGroupGuestStatus(guestAccess.status));

  if (shouldParticipate) {
    await ensureConversationParticipant(tx, conversation.id, args.userId);
    return;
  }

  await removeConversationParticipant(tx, conversation.id, args.userId);
}

export async function syncUserWithEventConversation(
  tx: ZeroTransaction,
  args: {
    eventId: string;
    userId: string;
  }
): Promise<void> {
  const conversation = await tx.run(
    zql.conversation.where('event_id', args.eventId).where('type', 'event').one()
  );

  if (!conversation) {
    return;
  }

  const participations = await tx.run(
    zql.event_participant.where('event_id', args.eventId).where('user_id', args.userId)
  );
  const shouldParticipate = participations.some(participant =>
    isActiveEventStatus(participant.status)
  );

  if (shouldParticipate) {
    await ensureConversationParticipant(tx, conversation.id, args.userId);
    return;
  }

  await removeConversationParticipant(tx, conversation.id, args.userId);
}

export async function recomputeUserCounters(
  tx: Transaction<Schema>,
  userId: string
): Promise<void> {
  const [subscribers, memberships, amendments] = await Promise.all([
    tx.run(zql.subscriber.where('user_id', userId)),
    tx.run(zql.group_membership.where('user_id', userId)),
    tx.run(zql.amendment.where('created_by_id', userId)),
  ]);

  const groups = memberships.filter(
    membership => membership.source !== 'derived' && isActiveGroupStatus(membership.status)
  ).length;

  await tx.mutate.user.update({
    id: userId,
    subscriber_count: subscribers.length,
    group_count: groups,
    amendment_count: amendments.length,
  });
}

export async function recomputeGroupCounters(
  tx: Transaction<Schema>,
  groupId: string
): Promise<void> {
  const [memberCount, signedUpMemberCount, subscribers, events, amendments] = await Promise.all([
    computeDistinctGroupMemberCount(tx, groupId),
    computeDistinctSignedUpGroupMemberCount(tx, groupId),
    tx.run(zql.subscriber.where('group_id', groupId)),
    tx.run(zql.event.where('group_id', groupId)),
    tx.run(zql.amendment.where('group_id', groupId)),
  ]);
  const activeEvents = events.filter(event => event.status !== 'cancelled').length;

  await tx.mutate.group.update({
    id: groupId,
    member_count: memberCount,
    signed_up_member_count: signedUpMemberCount,
    subscriber_count: subscribers.length,
    event_count: activeEvents,
    amendment_count: amendments.length,
  });
}

/**
 * Projects the event end time by summing all agenda item durations in order.
 * If the projected end time exceeds the current event.end_date (or no end_date exists),
 * updates event.end_date. Never shrinks the end time.
 */
export async function recomputeEventEndDate(tx: ZeroTransaction, eventId: string): Promise<void> {
  const [event, agendaItems] = await Promise.all([
    tx.run(zql.event.where('id', eventId).one()),
    tx.run(
      zql.agenda_item.where('event_id', eventId).orderBy('order_index', 'asc').orderBy('id', 'asc')
    ),
  ]);

  if (!event || typeof event.start_date !== 'number' || event.start_date <= 0) {
    return;
  }

  const projectedEnd = calculateAgendaEndTime(event.start_date, agendaItems);
  if (projectedEnd > (event.end_date ?? 0)) {
    await tx.mutate.event.update({
      id: eventId,
      end_date: projectedEnd,
      updated_at: Date.now(),
    });
  }
}

export async function recomputeEventCounters(
  tx: Transaction<Schema>,
  eventId: string
): Promise<void> {
  const [participantCount, subscribers, agendaItems] = await Promise.all([
    computeDistinctEventParticipantCount(tx, eventId),
    tx.run(zql.subscriber.where('event_id', eventId)),
    tx.run(zql.agenda_item.where('event_id', eventId)),
  ]);
  const agendaItemIds = agendaItems.map(item => item.id);
  const amendmentAgendaItems = agendaItems.filter(item => item.amendment_id);
  const amendmentIds = [...new Set(amendmentAgendaItems.map(item => item.amendment_id as string))];

  const [elections, changeRequests] = await Promise.all([
    agendaItemIds.length > 0
      ? tx.run(zql.election.where('agenda_item_id', 'IN', agendaItemIds))
      : Promise.resolve([]),
    amendmentIds.length > 0
      ? tx.run(zql.change_request.where('amendment_id', 'IN', amendmentIds))
      : Promise.resolve([]),
  ]);

  const openChangeRequests = changeRequests.filter(
    changeRequest =>
      isOpenChangeRequest(changeRequest.status) &&
      !changeRequest.obsolete_at &&
      !changeRequest.obsolete_reason
  ).length;

  await tx.mutate.event.update({
    id: eventId,
    participant_count: participantCount,
    subscriber_count: subscribers.length,
    election_count: elections.length,
    amendment_count: amendmentAgendaItems.length,
    open_change_request_count: openChangeRequests,
  });
}

export async function recomputeAmendmentCounters(
  tx: Transaction<Schema>,
  amendmentId: string
): Promise<void> {
  const [collaborators, subscribers, clones, changeRequests, supportVotes] = await Promise.all([
    tx.run(zql.amendment_collaborator.where('amendment_id', amendmentId)),
    tx.run(zql.subscriber.where('amendment_id', amendmentId)),
    tx.run(zql.amendment.where('clone_source_id', amendmentId)),
    tx.run(zql.change_request.where('amendment_id', amendmentId)),
    tx.run(zql.amendment_support_vote.where('amendment_id', amendmentId)),
  ]);

  const activeCollaborators = collaborators.filter(collaborator =>
    ACTIVE_COLLABORATOR_STATUSES.has(collaborator.status ?? '')
  ).length;

  const choices = [...latestSupportVotesByUser(supportVotes).values()].map(row =>
    amendmentSupportChoice(row.vote)
  );
  const upvotes = choices.filter(choice => choice === 1).length;
  const downvotes = choices.filter(choice => choice === -1).length;

  await tx.mutate.amendment.update({
    id: amendmentId,
    subscriber_count: subscribers.length,
    clone_count: clones.length,
    change_request_count: changeRequests.length,
    upvotes,
    downvotes,
    collaborator_count: activeCollaborators,
  });
}

export async function recomputeBlogCounters(
  tx: Transaction<Schema>,
  blogId: string
): Promise<void> {
  const [subscribers, supportVotes, threads] = await Promise.all([
    tx.run(zql.subscriber.where('blog_id', blogId)),
    tx.run(zql.blog_support_vote.where('blog_id', blogId)),
    tx.run(zql.thread.where('blog_id', blogId)),
  ]);

  const threadIds = threads.map(thread => thread.id);
  const comments =
    threadIds.length > 0 ? await tx.run(zql.comment.where('thread_id', 'IN', threadIds)) : [];

  const choices = [...latestSupportVotesByUser(supportVotes).values()].map(row =>
    blogSupportChoice(row.vote)
  );
  const upvotes = choices.filter(choice => choice === 1).length;
  const downvotes = choices.filter(choice => choice === -1).length;

  await tx.mutate.blog.update({
    id: blogId,
    subscriber_count: subscribers.length,
    supporter_count: upvotes,
    like_count: upvotes,
    upvotes,
    downvotes,
    comment_count: comments.length,
  });
}
