import { defineMutator } from '@rocicorp/zero';
import { z } from 'zod';
import { throwAppError } from '@/features/shared/errors/app-error';
import { afterCommit } from '@/server/after-commit';
import { mutators } from '../mutators';
import { zql } from '../schema';
import { fireNotification } from '../server-notify';
import { amendmentServerMutators } from '../amendments/server-mutators';
import { syncEntityHashtagsForCreate } from '../common/server-hashtags';
import {
  eventTitle,
  groupName,
  userName,
  isActiveEventStatus,
  isActiveGroupStatus,
  ensureEventConversation,
  recomputeEventCounters,
  recomputeGroupCounters,
  syncUserWithEventConversation,
} from '../server-helpers';
import { creatorEventRoleTemplates, creatorRoleId } from '../rbac/creator-bootstrap';
import { can } from '../rbac/can';
import { applyEventQueryAccess } from '../rbac/query-access';
import {
  eventCreateSchema,
  eventParticipantCreateSchema,
  eventParticipantDeleteSchema,
  eventParticipantUpdateSchema,
  eventOfflineParticipantCreateSchema,
  eventOfflineParticipantUpdateSchema,
  eventOfflineParticipantDeleteSchema,
  eventOfflineParticipantBulkImportSchema,
  eventParticipantRoleAssignSchema,
  eventParticipantRoleUnassignSchema,
  eventParticipantRolesSyncSchema,
  eventUpdateSchema,
  eventCancelSchema,
  eventFullCreateMutatorSchema,
  eventInviteGroupMembersSchema,
  eventInviteCohostGroupSchema,
  eventInviteCohostGroupsSchema,
  eventRemoveCohostGroupSchema,
  eventRespondToCohostInvitationSchema,
  createEventRoleSchema,
  deleteEventRoleSchema,
  bookMeetingSchema,
  cancelMeetingBookingSchema,
} from './schema';
import { resolveDefaultEventParticipantRoleId } from './shared-mutators';
import { reconcileGeneralAssemblyParticipantsForEvent } from './assembly-reconcile';
import { reconcileDelegateAllocationsForEvent } from './delegate-allocation-reconcile';
import { reconcileGroupGraph } from '../network/group-graph-reconcile';
import { appendEntityActivity, buildActivityChanges } from '../activity/shared';
import { loadGroupWithDerivedNetworkMeta } from '../groups/membership-helpers';
import {
  canCreateDelegateAssemblyForGroup,
  DELEGATE_ASSEMBLY_GROUP_ELIGIBILITY_MESSAGE,
} from '@/features/events/logic/delegateAssemblyEligibility';
import { normalizeChangeRequestVoteOrder } from '@/features/change-requests/logic/changeRequestVoteOrder';
import { reorderOpenChangeRequestVoteStepsForEvent } from '../agendas/change-request-vote-ordering';
import { agendaServerMutators } from '../agendas/server-mutators';
import {
  ATTENDANCE_MODE_CHANGE_LOCKED_MESSAGE,
  hasOpenElectorateSnapshot,
  resolveEventAttendanceMode,
} from './attendance-mode';
import {
  inviteEventCohostGroups,
  removeEventCohostGroup,
  respondToEventCohostInvitation,
} from './server-cohosts';
import { readEventNotificationAudience } from './notification-audience.server';

const EVENT_SCHEDULE_FIELDS = [
  'start_date',
  'end_date',
  'timezone',
  'is_recurring',
  'location_type',
  'location_name',
  'country',
  'region',
  'post_code',
  'city',
  'street',
  'house_number',
  'latitude',
  'longitude',
  'location_url',
  'stream_url',
] as const;

const EVENT_RECURRENCE_FIELDS = [
  'recurrence_pattern',
  'recurrence_rule',
  'recurrence_interval',
  'recurrence_days',
  'recurrence_end_date',
] as const;

function sameMeetingInstance(first?: number | null, second?: number | null) {
  return (first || null) === (second || null);
}

function meetingTime(timestamp: number, timezone: string | null | undefined) {
  const options = {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'shortOffset',
  } as const;
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat('sv-SE', { ...options, timeZone: timezone || 'UTC' });
  } catch {
    formatter = new Intl.DateTimeFormat('sv-SE', { ...options, timeZone: 'UTC' });
  }
  return formatter.format(timestamp);
}

async function addEventParticipantRoleLink(
  tx: Parameters<typeof mutators.events.create.fn>[0]['tx'],
  args: {
    event_participant_id: string;
    role_id: string;
    assigned_by_id?: string | null;
  }
) {
  const existingLink = await tx.run(
    zql.event_participant_role
      .where('event_participant_id', args.event_participant_id)
      .where('role_id', args.role_id)
      .one()
  );

  if (existingLink) {
    return existingLink.id;
  }

  const now = Date.now();
  const id = crypto.randomUUID();

  await tx.mutate.event_participant_role.insert({
    id,
    event_participant_id: args.event_participant_id,
    role_id: args.role_id,
    assigned_at: now,
    assigned_by_id: args.assigned_by_id ?? null,
    created_at: now,
  });

  return id;
}

async function syncEventParticipantRoleLinks(
  tx: Parameters<typeof mutators.events.create.fn>[0]['tx'],
  args: {
    event_participant_id: string;
    role_ids: string[];
    assigned_by_id?: string | null;
  }
) {
  const desiredRoleIds = [...new Set(args.role_ids.filter(Boolean))];
  const existingLinks = await tx.run(
    zql.event_participant_role.where('event_participant_id', args.event_participant_id)
  );
  const desiredRoleIdSet = new Set(desiredRoleIds);
  const existingRoleIds = new Set(existingLinks.map(link => link.role_id));

  for (const link of existingLinks) {
    if (!desiredRoleIdSet.has(link.role_id)) {
      await tx.mutate.event_participant_role.delete({ id: link.id });
    }
  }

  for (const roleId of desiredRoleIds) {
    if (!existingRoleIds.has(roleId)) {
      await addEventParticipantRoleLink(tx, {
        event_participant_id: args.event_participant_id,
        role_id: roleId,
        assigned_by_id: args.assigned_by_id,
      });
    }
  }
}

function sameStringSet(a: readonly string[], b: readonly string[]) {
  if (a.length !== b.length) return false;
  const bSet = new Set(b);
  return a.every(value => bSet.has(value));
}

async function eventParticipantRoleIds(
  tx: Parameters<typeof mutators.events.create.fn>[0]['tx'],
  participantId: string
) {
  const links = await tx.run(
    zql.event_participant_role.where('event_participant_id', participantId)
  );
  return links.map(link => link.role_id).filter(Boolean);
}

async function eventRolesWithRights(
  tx: Parameters<typeof mutators.events.create.fn>[0]['tx'],
  roleIds: readonly string[]
) {
  return Promise.all(
    roleIds.map(roleId => tx.run(zql.role.where('id', roleId).related('action_rights').one()))
  );
}

function isOrganizerLikeRole(
  role:
    | {
        name?: string | null;
        action_rights?: readonly { resource?: string | null; action?: string | null }[] | null;
      }
    | null
    | undefined
) {
  if (!role) return false;
  if (role.name === 'Organizer' || role.name === 'Admin') return true;
  return (role.action_rights ?? []).some(
    right =>
      (right.resource === 'events' &&
        (right.action === 'manage' || right.action === 'manage_participants')) ||
      (right.resource === 'notifications' && right.action === 'manageNotifications')
  );
}

async function eventRoleSummary(
  tx: Parameters<typeof mutators.events.create.fn>[0]['tx'],
  roleIds: readonly string[],
  fallback = 'Participant'
) {
  if (roleIds.length === 0) return fallback;
  const roles = await eventRolesWithRights(tx, roleIds);
  return roles.map(role => role?.name ?? 'Role').join(', ');
}

async function hasOrganizerLikeRole(
  tx: Parameters<typeof mutators.events.create.fn>[0]['tx'],
  roleIds: readonly string[]
) {
  const roles = await eventRolesWithRights(tx, roleIds);
  return roles.some(isOrganizerLikeRole);
}

async function notifyActiveEventParticipantRoleChange(
  tx: Parameters<typeof mutators.events.create.fn>[0]['tx'],
  actorUserId: string,
  participant: { id: string; event_id: string; user_id: string; status?: string | null },
  previousRoleIds: readonly string[]
) {
  if (!isActiveEventStatus(participant.status)) return;

  const nextRoleIds = await eventParticipantRoleIds(tx, participant.id);
  if (sameStringSet(previousRoleIds, nextRoleIds)) return;

  const [eTitle, wasOrganizer, isOrganizer, newRole] = await Promise.all([
    eventTitle(tx, participant.event_id),
    hasOrganizerLikeRole(tx, previousRoleIds),
    hasOrganizerLikeRole(tx, nextRoleIds),
    eventRoleSummary(tx, nextRoleIds),
  ]);

  if (!wasOrganizer && isOrganizer) {
    fireNotification('notifyOrganizerPromoted', {
      senderId: actorUserId,
      recipientUserId: participant.user_id,
      eventId: participant.event_id,
      eventTitle: eTitle,
    });
    return;
  }

  if (wasOrganizer && !isOrganizer) {
    fireNotification('notifyOrganizerDemoted', {
      senderId: actorUserId,
      recipientUserId: participant.user_id,
      eventId: participant.event_id,
      eventTitle: eTitle,
    });
    return;
  }

  fireNotification('notifyParticipationRoleChanged', {
    senderId: actorUserId,
    recipientUserId: participant.user_id,
    eventId: participant.event_id,
    eventTitle: eTitle,
    newRole,
  });
}

async function isConfirmedDelegateForEvent(
  tx: Parameters<typeof mutators.events.create.fn>[0]['tx'],
  eventId: string,
  userId: string
) {
  const delegates = await tx.run(
    zql.event_delegate.where('event_id', eventId).where('user_id', userId)
  );
  return delegates.some(delegate => delegate.status === 'confirmed');
}

async function isActiveMemberOfGroup(
  tx: Parameters<typeof mutators.events.create.fn>[0]['tx'],
  groupId: string,
  userId: string
) {
  const memberships = await tx.run(
    zql.group_membership.where('group_id', groupId).where('user_id', userId)
  );
  return memberships.some(membership => isActiveGroupStatus(membership.status));
}

async function assertEventParticipationEligibility(
  tx: Parameters<typeof mutators.events.create.fn>[0]['tx'],
  args: {
    event_id: string;
    user_id: string;
    allowInviteOnlyEvent: boolean;
    allowAssemblyGuestInvite?: boolean;
  }
) {
  const event = await tx.run(zql.event.where('id', args.event_id).one());

  if (!event) {
    throw new Error('Event not found.');
  }

  if (event.event_type === 'delegate_assembly') {
    if (args.allowAssemblyGuestInvite) {
      return event;
    }

    const isConfirmedDelegate = await isConfirmedDelegateForEvent(tx, args.event_id, args.user_id);
    if (!isConfirmedDelegate) {
      throw new Error('Only confirmed delegates can participate in this delegate assembly.');
    }
  }

  if (event.event_type === 'general_assembly') {
    if (args.allowAssemblyGuestInvite) {
      return event;
    }

    if (!event.group_id) {
      throw new Error('This general assembly is missing its associated group.');
    }

    const isGroupMember = await isActiveMemberOfGroup(tx, event.group_id, args.user_id);
    if (!isGroupMember) {
      throw new Error(
        'Only active members of the associated group can participate in this general assembly.'
      );
    }
  }

  if (event.event_type === 'on_invite' && !args.allowInviteOnlyEvent) {
    throw new Error('This event is by invitation only.');
  }

  return event;
}

async function isGuestInviteForEvent(
  tx: Parameters<typeof mutators.events.create.fn>[0]['tx'],
  args: {
    event_id: string;
    initial_role_id?: string | null;
    initial_role_ids?: string[];
  }
) {
  const explicitRoleIds = [...new Set((args.initial_role_ids ?? []).filter(Boolean))];

  if (args.initial_role_id && explicitRoleIds.length === 0) {
    explicitRoleIds.push(args.initial_role_id);
  }

  const roles = explicitRoleIds.length
    ? await tx.run(zql.role.where('event_id', args.event_id).where('scope', 'event'))
    : await tx.run(
        zql.role
          .where('event_id', args.event_id)
          .where('scope', 'event')
          .where('default_invite_role', true)
      );

  const candidateRoles = explicitRoleIds.length
    ? roles.filter(role => explicitRoleIds.includes(role.id))
    : roles;

  return candidateRoles.length > 0 && candidateRoles.every(role => role.assignee_kind === 'guest');
}

function isAssemblyEventType(eventType: string | null | undefined) {
  return eventType === 'general_assembly' || eventType === 'delegate_assembly';
}

async function inviteGroupMembers(
  tx: Parameters<typeof mutators.events.create.fn>[0]['tx'],
  ctx: { readonly userID: string },
  eventId: string,
  groupIds: readonly string[]
) {
  if (groupIds.length === 0) return;

  const targetIds = [...new Set(groupIds)];
  await can(tx, ctx, { action: 'manage_participants', resource: 'events', eventId });
  for (const groupId of targetIds) {
    await can(tx, ctx, { action: 'manage', resource: 'groupMemberships', groupId });
  }

  const [event, groups] = await Promise.all([
    tx.run(zql.event.where('id', eventId).one()),
    tx.run(zql.group.where('id', 'IN', targetIds)),
  ]);
  if (event?.event_type !== 'open' || event.status === 'cancelled') {
    throw new Error('Group invitations require an open event that has not been cancelled.');
  }
  if (groups.length !== targetIds.length) {
    throw new Error('Group not found.');
  }

  // The Zero transaction holds the authority lock across the roster read and inserts.
  const [memberships, participants] = await Promise.all([
    tx.run(zql.group_membership.where('group_id', 'IN', targetIds).orderBy('group_id', 'asc')),
    tx.run(zql.event_participant.where('event_id', event.id).where('instance_date', 'IS', null)),
  ]);
  const seenUserIds = new Set(participants.map(participant => participant.user_id));
  const invitedUserIds: string[] = [];
  const invitedCountByGroup = new Map<string, number>();
  for (const member of memberships) {
    if (!isActiveGroupStatus(member.status) || seenUserIds.has(member.user_id)) continue;
    seenUserIds.add(member.user_id);
    invitedUserIds.push(member.user_id);
    invitedCountByGroup.set(member.group_id, (invitedCountByGroup.get(member.group_id) ?? 0) + 1);
  }
  if (invitedUserIds.length === 0) return;

  const roleId = await resolveDefaultEventParticipantRoleId(tx, event.id, 'invited');
  const now = Date.now();
  for (const userId of invitedUserIds) {
    const participantId = crypto.randomUUID();
    await tx.mutate.event_participant.insert({
      id: participantId,
      event_id: event.id,
      instance_date: null,
      user_id: userId,
      group_id: null,
      status: 'invited',
      visibility: event.visibility ?? 'public',
      created_at: now,
    });
    if (roleId) {
      await addEventParticipantRoleLink(tx, {
        event_participant_id: participantId,
        role_id: roleId,
        assigned_by_id: ctx.userID,
      });
    }
  }

  for (const [groupId, count] of invitedCountByGroup) {
    await appendEntityActivity(tx, ctx, {
      table: 'event_activity',
      entityField: 'event_id',
      entityId: event.id,
      action: 'participant_added',
      severity: 'high',
      context: { operation: 'group_invitations', group_id: groupId, count },
    });
  }
  await recomputeEventCounters(tx, event.id);
  for (const userId of invitedUserIds) {
    void afterCommit(`event-invite:${event.id}:${userId}`, () =>
      fireNotification('notifyEventInvite', {
        senderId: ctx.userID,
        recipientUserId: userId,
        eventId: event.id,
        eventTitle: event.title ?? 'Event',
      })
    );
  }
}

async function normalizeOfflineParticipantChannelsForEvent(
  tx: Parameters<typeof mutators.events.create.fn>[0]['tx'],
  eventId: string
) {
  const event = await tx.run(zql.event.where('id', eventId).one());
  if (!event) {
    return;
  }

  const attendanceMode = resolveEventAttendanceMode(event);
  const offlineParticipants = await tx.run(
    zql.event_offline_participant.where('event_id', eventId)
  );

  for (const offlineParticipant of offlineParticipants) {
    const nextParticipationChannel =
      attendanceMode === 'offline'
        ? 'offline'
        : attendanceMode === 'hybrid'
          ? offlineParticipant.connected_user_id &&
            offlineParticipant.participation_channel !== 'offline'
            ? 'online'
            : 'offline'
          : offlineParticipant.connected_user_id
            ? 'online'
            : offlineParticipant.participation_channel;

    if (nextParticipationChannel !== offlineParticipant.participation_channel) {
      await tx.mutate.event_offline_participant.update({
        id: offlineParticipant.id,
        participation_channel: nextParticipationChannel,
        updated_at: Date.now(),
      });
    }
  }
}

async function assertAttendanceModeCanChange(
  tx: Parameters<typeof mutators.events.create.fn>[0]['tx'],
  eventId: string
) {
  const agendaItems = await tx.run(zql.agenda_item.where('event_id', eventId));

  for (const agendaItem of agendaItems) {
    const [votes, elections] = await Promise.all([
      tx.run(zql.vote.where('agenda_item_id', agendaItem.id)),
      tx.run(zql.election.where('agenda_item_id', agendaItem.id)),
    ]);
    if (hasOpenElectorateSnapshot(votes) || hasOpenElectorateSnapshot(elections)) {
      throw new Error(ATTENDANCE_MODE_CHANGE_LOCKED_MESSAGE);
    }
  }
}

async function assertDelegateAssemblyGroupEligibility(
  tx: Parameters<typeof mutators.events.create.fn>[0]['tx'],
  groupId: string | null | undefined
) {
  if (!groupId) {
    throw new Error('Delegate assemblies must be linked to a group.');
  }

  const group = await loadGroupWithDerivedNetworkMeta(tx, groupId);
  if (!group) {
    throw new Error('Associated group not found.');
  }

  if (!canCreateDelegateAssemblyForGroup(group)) {
    throw new Error(DELEGATE_ASSEMBLY_GROUP_ELIGIBILITY_MESSAGE);
  }
}

async function assertEventStatusTransitionEligibility(
  tx: Parameters<typeof mutators.events.create.fn>[0]['tx'],
  args: {
    event_id: string;
    user_id: string;
    old_status: string | null | undefined;
    new_status: string | null | undefined;
  }
) {
  const becameActive =
    args.new_status !== undefined &&
    isActiveEventStatus(args.new_status) &&
    !isActiveEventStatus(args.old_status);

  if (!becameActive) {
    return;
  }

  await assertEventParticipationEligibility(tx, {
    event_id: args.event_id,
    user_id: args.user_id,
    allowInviteOnlyEvent: args.old_status === 'invited',
  });
}

export const eventServerMutatorInternals = {
  addEventParticipantRoleLink,
  syncEventParticipantRoleLinks,
  sameStringSet,
  eventParticipantRoleIds,
  eventRolesWithRights,
  isOrganizerLikeRole,
  eventRoleSummary,
  hasOrganizerLikeRole,
  notifyActiveEventParticipantRoleChange,
  isConfirmedDelegateForEvent,
  isActiveMemberOfGroup,
  assertEventParticipationEligibility,
  isGuestInviteForEvent,
  isAssemblyEventType,
  normalizeOfflineParticipantChannelsForEvent,
  assertAttendanceModeCanChange,
  assertDelegateAssemblyGroupEligibility,
  assertEventStatusTransitionEligibility,
};

/** Server-only mutators — override the shared mutators with additional server-side logic (e.g. notifications). */
export const eventServerMutators = {
  create: defineMutator(eventCreateSchema, async ({ tx, ctx, args }) => {
    if (args.event_type === 'delegate_assembly') {
      await assertDelegateAssemblyGroupEligibility(tx, args.group_id);
    }

    await mutators.events.create.fn({ tx, ctx, args });

    const now = Date.now();

    const eventRoleTemplates = creatorEventRoleTemplates(args.event_type);
    const defaultInviteRole = eventRoleTemplates.find(roleDef => roleDef.default_invite_role);
    const defaultInviteRoleId = defaultInviteRole
      ? await creatorRoleId('event', args.id, defaultInviteRole.name)
      : await creatorRoleId('event', args.id, 'Participant');

    await ensureEventConversation(tx, {
      eventId: args.id,
      name: args.title,
      requestedById: ctx.userID,
      createdAt: now,
    });
    await syncUserWithEventConversation(tx, {
      eventId: args.id,
      userId: ctx.userID,
    });

    // Auto-invite group members for General Assembly events
    if (args.event_type === 'general_assembly' && args.group_id) {
      await reconcileGeneralAssemblyParticipantsForEvent(tx, args.id, ctx.userID);
    }

    if (args.event_type === 'delegate_assembly') {
      await reconcileDelegateAllocationsForEvent(tx, args.id);
    }

    if (isAssemblyEventType(args.event_type)) {
      await reconcileGroupGraph(tx, {
        groupIds: [args.group_id],
        eventIds: [args.id],
        assignedById: ctx.userID,
        reason: 'event-create',
      });
      await appendEntityActivity(tx, ctx, {
        table: 'event_activity',
        entityField: 'event_id',
        entityId: args.id,
        action: 'delegates_reconciled',
        severity: 'high',
        actorType: 'system',
        context: { reason: 'event-create-assembly-reconcile', event_type: args.event_type },
      });
    }

    // Auto-invite specific users for OnInvite events
    if (args.event_type === 'on_invite' && args.invited_user_ids?.length) {
      let invitedCount = 0;
      for (const userId of args.invited_user_ids) {
        if (userId === ctx.userID) continue; // skip creator (already added)
        const participationId = crypto.randomUUID();
        await tx.mutate.event_participant.insert({
          id: participationId,
          event_id: args.id,
          user_id: userId,
          group_id: args.group_id ?? null,
          status: 'invited',
          visibility: args.visibility ?? 'public',
          created_at: now,
        });

        if (defaultInviteRoleId) {
          await syncEventParticipantRoleLinks(tx, {
            event_participant_id: participationId,
            role_ids: [defaultInviteRoleId],
            assigned_by_id: ctx.userID,
          });
        }
        invitedCount += 1;
      }
      if (invitedCount > 0) {
        await appendEntityActivity(tx, ctx, {
          table: 'event_activity',
          entityField: 'event_id',
          entityId: args.id,
          action: 'participant_added',
          severity: 'high',
          context: { operation: 'initial_invitations', count: invitedCount },
        });
      }
    }

    await recomputeEventCounters(tx, args.id);

    if (args.group_id) {
      await recomputeGroupCounters(tx, args.group_id);
      const notification = {
        senderId: ctx.userID,
        groupId: args.group_id,
        groupName: await groupName(tx, args.group_id),
        eventId: args.id,
        eventTitle: args.title,
      };
      void afterCommit(`group-event-assigned:${args.id}:${args.group_id}`, () =>
        fireNotification('notifyGroupEventAssigned', notification)
      );
    }
  }),

  createFull: defineMutator(eventFullCreateMutatorSchema, async ({ tx, ctx, args }) => {
    if (args.agenda_items?.length) {
      const event = await tx.run(zql.event.where('id', args.event.id).one());
      if (event?.creator_id === ctx.userID) {
        const items = await tx.run(
          zql.agenda_item.where('event_id', event.id).where('creator_id', ctx.userID)
        );
        const savedIds = new Set(items.map(item => item.id));
        if (args.agenda_items.every(item => savedIds.has(item.id))) return;
      }
    }
    await eventServerMutators.create.fn({ tx, ctx, args: args.event });
    if (args.cohost_group_ids?.length) {
      await inviteEventCohostGroups(tx, ctx, args.event.id, args.cohost_group_ids);
    }
    const inviteGroupIds = args.invite_group_ids ?? [];
    await inviteGroupMembers(tx, ctx, args.event.id, [
      ...inviteGroupIds,
      ...(args.invite_group_id ? [args.invite_group_id] : []),
    ]);
    await syncEntityHashtagsForCreate(tx, ctx, 'event', args.event.id, args.hashtags);

    for (const completion of args.process_task_completions ?? []) {
      await amendmentServerMutators.completeProcessTaskWithEvent.fn({
        tx,
        ctx,
        args: completion,
      });
    }
    if (args.agenda_items?.length) {
      const { appendEventAgendaBatch } = await import('../agendas/server-mutators');
      await appendEventAgendaBatch(tx, ctx, args.event.id, args.agenda_items);
    }
  }),

  inviteGroupMembers: defineMutator(eventInviteGroupMembersSchema, ({ tx, ctx, args }) =>
    inviteGroupMembers(
      tx,
      ctx,
      args.event_id,
      'group_ids' in args ? args.group_ids : [args.group_id]
    )
  ),
  inviteCohostGroup: defineMutator(eventInviteCohostGroupSchema, ({ tx, ctx, args }) =>
    inviteEventCohostGroups(tx, ctx, args.event_id, [args.group_id])
  ),
  inviteCohostGroups: defineMutator(eventInviteCohostGroupsSchema, ({ tx, ctx, args }) =>
    inviteEventCohostGroups(tx, ctx, args.event_id, args.group_ids)
  ),
  respondToCohostInvitation: defineMutator(
    eventRespondToCohostInvitationSchema,
    ({ tx, ctx, args }) => respondToEventCohostInvitation(tx, ctx, args.id, args.decision)
  ),
  removeCohostGroup: defineMutator(eventRemoveCohostGroupSchema, ({ tx, ctx, args }) =>
    removeEventCohostGroup(tx, ctx, args.id, args.status)
  ),

  createOfflineParticipant: defineMutator(
    eventOfflineParticipantCreateSchema,
    async ({ tx, ctx, args }) => {
      await mutators.events.createOfflineParticipant.fn({ tx, ctx, args });
      await recomputeEventCounters(tx, args.event_id);
    }
  ),

  updateOfflineParticipant: defineMutator(
    eventOfflineParticipantUpdateSchema,
    async ({ tx, ctx, args }) => {
      const existingOfflineParticipant = await tx.run(
        zql.event_offline_participant.where('id', args.id).one()
      );

      await mutators.events.updateOfflineParticipant.fn({ tx, ctx, args });

      if (!existingOfflineParticipant) {
        return;
      }

      await recomputeEventCounters(tx, existingOfflineParticipant.event_id);
    }
  ),

  deleteOfflineParticipant: defineMutator(
    eventOfflineParticipantDeleteSchema,
    async ({ tx, ctx, args }) => {
      const existingOfflineParticipant = await tx.run(
        zql.event_offline_participant.where('id', args.id).one()
      );

      await mutators.events.deleteOfflineParticipant.fn({ tx, ctx, args });

      if (!existingOfflineParticipant) {
        return;
      }

      await recomputeEventCounters(tx, existingOfflineParticipant.event_id);
    }
  ),

  importOfflineParticipants: defineMutator(
    eventOfflineParticipantBulkImportSchema,
    async ({ tx, ctx, args }) => {
      await mutators.events.importOfflineParticipants.fn({ tx, ctx, args });
      await recomputeEventCounters(tx, args.event_id);
    }
  ),

  joinEvent: defineMutator(eventParticipantCreateSchema, async ({ tx, ctx, args }) => {
    await assertEventParticipationEligibility(tx, {
      event_id: args.event_id,
      user_id: ctx.userID,
      allowInviteOnlyEvent: false,
    });

    await mutators.events.joinEvent.fn({ tx, ctx, args });

    await recomputeEventCounters(tx, args.event_id);

    if (isActiveEventStatus(args.status)) {
      await syncUserWithEventConversation(tx, {
        eventId: args.event_id,
        userId: ctx.userID,
      });
    }

    if (args.status === 'requested' && args.event_id) {
      const [eTitle, uName] = await Promise.all([
        eventTitle(tx, args.event_id),
        userName(tx, ctx.userID),
      ]);
      fireNotification('notifyParticipationRequest', {
        senderId: ctx.userID,
        senderName: uName,
        eventId: args.event_id,
        eventTitle: eTitle,
      });
    }
  }),

  inviteParticipant: defineMutator(eventParticipantCreateSchema, async ({ tx, ctx, args }) => {
    if (args.user_id) {
      const allowAssemblyGuestInvite = await isGuestInviteForEvent(tx, {
        event_id: args.event_id,
        initial_role_id: args.initial_role_id,
        initial_role_ids: args.initial_role_ids,
      });

      await assertEventParticipationEligibility(tx, {
        event_id: args.event_id,
        user_id: args.user_id,
        allowInviteOnlyEvent: true,
        allowAssemblyGuestInvite,
      });
    }

    await mutators.events.inviteParticipant.fn({ tx, ctx, args });

    await recomputeEventCounters(tx, args.event_id);

    if (args.user_id && args.event_id) {
      const eTitle = await eventTitle(tx, args.event_id);
      fireNotification('notifyEventInvite', {
        senderId: ctx.userID,
        recipientUserId: args.user_id,
        eventId: args.event_id,
        eventTitle: eTitle,
      });
    }
  }),

  leaveEvent: defineMutator(eventParticipantDeleteSchema, async ({ tx, ctx, args }) => {
    const participation = await tx.run(zql.event_participant.where('id', args.id).one());

    await mutators.events.leaveEvent.fn({ tx, ctx, args });

    if (!participation) return;

    await recomputeEventCounters(tx, participation.event_id);
    await syncUserWithEventConversation(tx, {
      eventId: participation.event_id,
      userId: participation.user_id,
    });

    const eId = participation.event_id;
    const partUserId = participation.user_id;
    const status = participation.status;
    const isSelf = ctx.userID === partUserId;

    const [eTitle, uName] = await Promise.all([eventTitle(tx, eId), userName(tx, partUserId)]);

    if (isSelf) {
      if (status === 'requested') {
        fireNotification('notifyEventRequestWithdrawn', {
          senderId: ctx.userID,
          senderName: uName,
          eventId: eId,
          eventTitle: eTitle,
        });
      } else if (status === 'invited') {
        fireNotification('notifyEventInvitationDeclined', {
          senderId: ctx.userID,
          senderName: uName,
          eventId: eId,
          eventTitle: eTitle,
        });
      } else {
        fireNotification('notifyParticipationWithdrawn', {
          senderId: ctx.userID,
          senderName: uName,
          eventId: eId,
          eventTitle: eTitle,
        });
      }
    } else {
      if (status === 'requested') {
        fireNotification('notifyParticipationRejected', {
          senderId: ctx.userID,
          recipientUserId: partUserId,
          eventId: eId,
          eventTitle: eTitle,
        });
      } else {
        fireNotification('notifyParticipationRemoved', {
          senderId: ctx.userID,
          recipientUserId: partUserId,
          eventId: eId,
          eventTitle: eTitle,
        });
      }
    }
  }),

  updateParticipant: defineMutator(eventParticipantUpdateSchema, async ({ tx, ctx, args }) => {
    const oldPart = await tx.run(zql.event_participant.where('id', args.id).one());

    if (oldPart) {
      await assertEventStatusTransitionEligibility(tx, {
        event_id: oldPart.event_id,
        user_id: oldPart.user_id,
        old_status: oldPart.status,
        new_status: args.status,
      });
    }

    await mutators.events.updateParticipant.fn({ tx, ctx, args });

    if (!oldPart) return;

    await recomputeEventCounters(tx, oldPart.event_id);

    if (args.status !== undefined) {
      await syncUserWithEventConversation(tx, {
        eventId: oldPart.event_id,
        userId: oldPart.user_id,
      });
    }

    const eId = oldPart.event_id;
    const partUserId = oldPart.user_id;
    const oldStatus = oldPart.status;
    const newStatus = args.status;
    const isSelf = ctx.userID === partUserId;

    const eTitle = await eventTitle(tx, eId);

    if (newStatus === 'active' && (oldStatus === 'requested' || oldStatus === 'invited')) {
      if (isSelf) {
        const uName = await userName(tx, ctx.userID);
        fireNotification('notifyEventInvitationAccepted', {
          senderId: ctx.userID,
          senderName: uName,
          eventId: eId,
          eventTitle: eTitle,
        });
      } else {
        fireNotification('notifyParticipationApproved', {
          senderId: ctx.userID,
          recipientUserId: partUserId,
          eventId: eId,
          eventTitle: eTitle,
        });
      }
    }
  }),

  addParticipantRole: defineMutator(eventParticipantRoleAssignSchema, async ({ tx, ctx, args }) => {
    const participant = await tx.run(
      zql.event_participant.where('id', args.event_participant_id).one()
    );
    const previousRoleIds = participant
      ? await eventParticipantRoleIds(tx, args.event_participant_id)
      : [];

    await mutators.events.addParticipantRole.fn({ tx, ctx, args });

    if (!participant) return;
    await notifyActiveEventParticipantRoleChange(tx, ctx.userID, participant, previousRoleIds);
  }),

  removeParticipantRole: defineMutator(
    eventParticipantRoleUnassignSchema,
    async ({ tx, ctx, args }) => {
      const participant = await tx.run(
        zql.event_participant.where('id', args.event_participant_id).one()
      );
      const previousRoleIds = participant
        ? await eventParticipantRoleIds(tx, args.event_participant_id)
        : [];

      await mutators.events.removeParticipantRole.fn({ tx, ctx, args });

      if (!participant) return;
      await notifyActiveEventParticipantRoleChange(tx, ctx.userID, participant, previousRoleIds);
    }
  ),

  syncParticipantRoles: defineMutator(
    eventParticipantRolesSyncSchema,
    async ({ tx, ctx, args }) => {
      const participant = await tx.run(
        zql.event_participant.where('id', args.event_participant_id).one()
      );
      const previousRoleIds = participant
        ? await eventParticipantRoleIds(tx, args.event_participant_id)
        : [];

      await mutators.events.syncParticipantRoles.fn({ tx, ctx, args });

      if (!participant) return;
      await notifyActiveEventParticipantRoleChange(tx, ctx.userID, participant, previousRoleIds);
    }
  ),

  update: defineMutator(eventUpdateSchema, async ({ tx, ctx, args }) => {
    const previousEvent = await tx.run(zql.event.where('id', args.id).one());
    if (
      args.accreditation_required !== undefined &&
      previousEvent &&
      args.accreditation_required !== previousEvent.accreditation_required
    ) {
      const agendaItems = await tx.run(zql.agenda_item.where('event_id', args.id));
      for (const agendaItem of agendaItems) {
        const [votes, elections] = await Promise.all([
          tx.run(zql.vote.where('agenda_item_id', agendaItem.id)),
          tx.run(zql.election.where('agenda_item_id', agendaItem.id)),
        ]);
        const snapshottedVote = votes.some(vote => vote.electorate_snapshotted_at != null);
        const snapshottedElection = elections.some(
          election => election.electorate_snapshotted_at != null
        );
        if (snapshottedVote || snapshottedElection) {
          throw new Error(
            'Accreditation requirements cannot be changed after the first final ballot snapshot.'
          );
        }
      }
    }
    const nextEventType = args.event_type ?? previousEvent?.event_type ?? null;
    const nextGroupId =
      args.group_id !== undefined ? args.group_id : (previousEvent?.group_id ?? null);
    const assignedGroupId =
      previousEvent && args.group_id && args.group_id !== previousEvent.group_id
        ? args.group_id
        : null;
    const nextAttendanceMode = resolveEventAttendanceMode({
      attendance_mode: args.attendance_mode ?? previousEvent?.attendance_mode,
      location_type: args.location_type ?? previousEvent?.location_type,
    });
    const attendanceModeChanged =
      nextAttendanceMode !==
      resolveEventAttendanceMode({
        attendance_mode: previousEvent?.attendance_mode,
        location_type: previousEvent?.location_type,
      });
    const previousChangeRequestVoteOrder = normalizeChangeRequestVoteOrder(
      previousEvent?.change_request_vote_order
    );
    const nextChangeRequestVoteOrder = normalizeChangeRequestVoteOrder(
      args.change_request_vote_order ?? previousEvent?.change_request_vote_order
    );
    const changeRequestVoteOrderChanged =
      args.change_request_vote_order !== undefined &&
      nextChangeRequestVoteOrder !== previousChangeRequestVoteOrder;

    if (previousEvent && attendanceModeChanged) {
      await assertAttendanceModeCanChange(tx, args.id);
    }

    if (nextEventType === 'delegate_assembly') {
      await assertDelegateAssemblyGroupEligibility(tx, nextGroupId);
    }

    await mutators.events.update.fn({ tx, ctx, args });

    if (changeRequestVoteOrderChanged) {
      await reorderOpenChangeRequestVoteStepsForEvent(tx, args.id, nextChangeRequestVoteOrder);
    }

    if (args.title !== undefined && previousEvent?.title !== args.title) {
      const eventConversation = await tx.run(
        zql.conversation.where('event_id', args.id).where('type', 'event').one()
      );

      if (eventConversation) {
        await tx.mutate.conversation.update({
          id: eventConversation.id,
          name: args.title?.trim() || null,
        });
      }
    }

    const eTitle = args.title ?? previousEvent?.title ?? 'Event';
    const scheduleChanged =
      previousEvent &&
      (attendanceModeChanged ||
        buildActivityChanges(previousEvent, args, EVENT_SCHEDULE_FIELDS).length > 0 ||
        (previousEvent.is_recurring &&
          buildActivityChanges(previousEvent, args, EVENT_RECURRENCE_FIELDS).length > 0));
    if (scheduleChanged) {
      const recipientUserIds = await readEventNotificationAudience(tx, args.id, ctx.userID);
      void afterCommit(`event-schedule-changed:${args.id}`, () =>
        fireNotification('notifyScheduleChanged', {
          senderId: ctx.userID,
          eventId: args.id,
          eventTitle: eTitle,
          recipientUserIds,
        })
      );
    }

    if (assignedGroupId) {
      fireNotification('notifyGroupEventAssigned', {
        senderId: ctx.userID,
        groupId: assignedGroupId,
        groupName: await groupName(tx, assignedGroupId),
        eventId: args.id,
        eventTitle: eTitle,
      });
    }

    if (attendanceModeChanged) {
      await normalizeOfflineParticipantChannelsForEvent(tx, args.id);
    }

    if (nextEventType === 'general_assembly') {
      await reconcileGeneralAssemblyParticipantsForEvent(tx, args.id, ctx.userID);
    }

    if (nextEventType === 'delegate_assembly') {
      await reconcileDelegateAllocationsForEvent(tx, args.id);
    }

    if (isAssemblyEventType(nextEventType)) {
      await reconcileGroupGraph(tx, {
        groupIds: [nextGroupId],
        eventIds: [args.id],
        assignedById: ctx.userID,
        reason: 'event-update',
      });
      await appendEntityActivity(tx, ctx, {
        table: 'event_activity',
        entityField: 'event_id',
        entityId: args.id,
        action: 'delegates_reconciled',
        severity: 'high',
        actorType: 'system',
        context: { reason: 'event-update-assembly-reconcile', event_type: nextEventType },
      });
    }
  }),

  cancel: defineMutator(eventCancelSchema, async ({ tx, ctx, args }) => {
    const eTitle = await eventTitle(tx, args.id);

    // Read event before cancel to get group_id
    const ev = await tx.run(zql.event.where('id', args.id).one());

    await mutators.events.cancel.fn({ tx, ctx, args });

    let reassignmentEventTitle: string | undefined;
    if (args.reassignment) {
      const { event_id: targetId, agenda_item_ids: selectedIds } = args.reassignment;
      const target = await tx.run(zql.event.where('id', targetId).one());
      if (
        targetId === args.id ||
        !ev?.group_id ||
        !target ||
        target.group_id !== ev.group_id ||
        target.status === 'cancelled' ||
        (target.start_date ?? 0) <= Date.now()
      ) {
        throw new Error('Invalid event for agenda reassignment');
      }
      reassignmentEventTitle = target.title ?? undefined;
      await can(tx, ctx, { action: 'create', resource: 'agendaItems', eventId: targetId });
      const ids = [...new Set(selectedIds)];
      const items = await tx.run(
        zql.agenda_item
          .where('event_id', args.id)
          .where('id', 'IN', ids)
          .orderBy('order_index', 'asc')
          .orderBy('id', 'asc')
      );
      if (items.length !== ids.length) throw new Error('Selected agenda items are unavailable');

      const lastItem = await tx.run(
        zql.agenda_item
          .where('event_id', targetId)
          .where('order_index', 'IS NOT', null)
          .orderBy('order_index', 'desc')
          .one()
      );
      const lastIndex = lastItem?.order_index ?? 0;
      for (const [index, item] of items.entries()) {
        await agendaServerMutators.updateAgendaItem.fn({
          tx,
          ctx,
          args: { id: item.id, event_id: targetId, order_index: lastIndex + index + 1 },
        });
      }
    }

    if (ev?.group_id) {
      await recomputeGroupCounters(tx, ev.group_id);
    }

    if (ev && ev.status !== 'cancelled') {
      void afterCommit(`event-cancelled:${args.id}`, () =>
        fireNotification('notifyEventCancelled', {
          senderId: ctx.userID,
          eventId: args.id,
          eventTitle: eTitle,
          cancellationReason: args.cancel_reason,
          reassignmentEventId: args.reassignment?.event_id,
          reassignmentEventTitle,
        })
      );
    }
  }),

  finalizeDelegates: defineMutator(z.object({ eventId: z.string() }), async ({ tx, ctx, args }) => {
    const event = await tx.run(zql.event.where('id', args.eventId).one());
    await mutators.events.finalizeDelegates.fn({ tx, ctx, args });
    if (event && event.delegate_distribution_status !== 'finalized') {
      void afterCommit(`delegates-finalized:${event.id}`, () =>
        fireNotification('notifyDelegatesFinalized', {
          senderId: ctx.userID,
          eventId: event.id,
          eventTitle: event.title ?? 'Event',
        })
      );
    }
  }),

  // Event role overrides
  createRole: defineMutator(createEventRoleSchema, async ({ tx, ctx, args }) => {
    await mutators.events.createRole.fn({ tx, ctx, args });

    if (args.event_id) {
      fireNotification('notifyEventRoleCreated', {
        senderId: ctx.userID,
        eventId: args.event_id,
        eventTitle: await eventTitle(tx, args.event_id),
        roleTitle: args.name,
      });
    }
  }),

  deleteRole: defineMutator(deleteEventRoleSchema, async ({ tx, ctx, args }) => {
    const pos = await tx.run(zql.role.where('id', args.id).one());

    await mutators.events.deleteRole.fn({ tx, ctx, args });

    if (pos?.event_id) {
      fireNotification('notifyEventRoleDeleted', {
        senderId: ctx.userID,
        eventId: pos.event_id,
        eventTitle: await eventTitle(tx, pos.event_id),
        roleTitle: pos.name ?? 'Role',
      });
    }
  }),

  // Meeting booking (meetings as events)
  bookMeeting: defineMutator(bookMeetingSchema, async ({ tx, ctx, args }) => {
    const ev = await tx.run(
      applyEventQueryAccess(zql.event.where('id', args.event_id), ctx.userID).one()
    );
    if (!ev?.is_bookable || ev.status === 'cancelled' || ctx.userID === ev.creator_id) {
      throwAppError('action_blocked');
    }

    const maxBookings = ev.max_bookings ?? 1;
    const allParticipants = await tx.run(zql.event_participant.where('event_id', args.event_id));
    const instanceBookings = allParticipants.filter(
      p => p.user_id !== ev.creator_id && sameMeetingInstance(p.instance_date, args.instance_date)
    );
    if (instanceBookings.some(p => p.user_id === ctx.userID)) return;
    if (instanceBookings.length >= maxBookings) throwAppError('action_blocked');

    await mutators.events.bookMeeting.fn({ tx, ctx, args });

    await recomputeEventCounters(tx, args.event_id);
    await syncUserWithEventConversation(tx, {
      eventId: args.event_id,
      userId: ctx.userID,
    });

    const timestamp = args.instance_date || ev.start_date;
    if (ev.creator_id && timestamp != null) {
      fireNotification('notifyMeetingBooked', {
        senderId: ctx.userID,
        senderName: await userName(tx, ctx.userID),
        recipientUserId: ev.creator_id,
        eventId: args.event_id,
        eventTitle: ev.title ?? undefined,
        meetingTime: meetingTime(timestamp, ev.timezone),
      });
    }
  }),

  cancelMeetingBooking: defineMutator(cancelMeetingBookingSchema, async ({ tx, ctx, args }) => {
    const ev = await tx.run(zql.event.where('id', args.event_id).one());
    if (!ev || ev.creator_id === ctx.userID) return;
    const bookings = await tx.run(
      zql.event_participant.where('event_id', args.event_id).where('user_id', ctx.userID)
    );
    const booking = bookings.find(row =>
      sameMeetingInstance(row.instance_date, args.instance_date)
    );
    if (!booking) return;

    await mutators.events.cancelMeetingBooking.fn({ tx, ctx, args });

    await recomputeEventCounters(tx, args.event_id);
    await syncUserWithEventConversation(tx, {
      eventId: args.event_id,
      userId: ctx.userID,
    });

    const timestamp = booking.instance_date || ev.start_date;
    if (ev.creator_id && timestamp != null) {
      fireNotification('notifyMeetingCancelled', {
        senderId: ctx.userID,
        senderName: await userName(tx, ctx.userID),
        recipientUserId: ev.creator_id,
        eventId: args.event_id,
        eventTitle: ev.title ?? undefined,
        meetingTime: meetingTime(timestamp, ev.timezone),
      });
    }
  }),
};
