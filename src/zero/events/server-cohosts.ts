import type { Transaction } from '@rocicorp/zero';
import { afterCommit } from '@/server/after-commit';
import { zql, type Schema } from '../schema';
import { can } from '../rbac/can';
import { isPermissionError } from '../rbac/errors';
import { applyGroupDiscoveryQueryAccess } from '../rbac/query-access';
import { fireNotification } from '../server-notify';
import { supportsEventCohosts } from './cohosts';

type EventTransaction = Transaction<Schema>;
interface Actor {
  readonly userID: string;
}

async function notifyCohostGroup(
  tx: EventTransaction,
  senderId: string,
  invitationId: string,
  groupId: string,
  decision?: 'accept' | 'decline' | 'withdraw' | 'end',
  notified = new Set<string>()
) {
  const group = await tx.run(
    zql.group
      .where('id', groupId)
      .related('memberships', q => q.where('status', 'IN', ['active', 'member', 'admin']))
      .related('guest_accesses', q => q.where('status', 'active'))
      .one()
  );
  if (!group) return;
  const candidates = new Set([
    group.owner_id,
    ...group.memberships.map(row => row.user_id),
    ...group.guest_accesses.map(row => row.user_id),
  ]);
  candidates.delete(senderId);
  const recipientIds = await Promise.all(
    [...candidates].map(async userId => {
      if (!userId) return null;
      try {
        await can(tx, { userID: userId }, { action: 'manage', resource: 'events', groupId });
        return userId;
      } catch (error) {
        if (!isPermissionError(error)) throw error;
        return null;
      }
    })
  );
  const personalRecipients = recipientIds.filter((id): id is string => !!id && !notified.has(id));
  for (const id of personalRecipients) notified.add(id);
  void afterCommit(`event-cohost:${invitationId}:${groupId}:${decision ?? 'invite'}`, async () => {
    const params = { senderId, groupId, decision };
    await fireNotification('notifyEventCohostInvitation', params);
    await Promise.all(
      personalRecipients.map(recipientUserId =>
        fireNotification('notifyEventCohostInvitation', { ...params, recipientUserId })
      )
    );
  });
}

export async function inviteEventCohostGroups(
  tx: EventTransaction,
  ctx: Actor,
  eventId: string,
  groupIds: readonly string[]
) {
  if (groupIds.length === 0) return;

  await can(tx, ctx, { action: 'manage', resource: 'events', eventId });
  const event = await tx.run(zql.event.where('id', eventId).one());
  const invitingGroupId = event?.group_id;
  if (
    !event ||
    !invitingGroupId ||
    !supportsEventCohosts(event.event_type) ||
    event.status === 'cancelled'
  ) {
    throw new Error(
      'Cohost invitations require an active open or invite-only event with a primary group.'
    );
  }

  const targetIds = [...new Set(groupIds)];
  if (targetIds.includes(invitingGroupId)) {
    throw new Error('The primary group already hosts this event.');
  }
  await can(tx, ctx, { action: 'create', resource: 'events', groupId: invitingGroupId });

  const [invitingGroup, groups, existing] = await Promise.all([
    tx.run(zql.group.where('id', invitingGroupId).one()),
    tx.run(applyGroupDiscoveryQueryAccess(zql.group.where('id', 'IN', targetIds), ctx.userID)),
    tx.run(zql.event_cohost_group.where('event_id', eventId).where('group_id', 'IN', targetIds)),
  ]);
  if (
    !invitingGroup ||
    groups.length !== targetIds.length ||
    groups.some(
      group => (group.tutorial_run_id ?? null) !== (invitingGroup.tutorial_run_id ?? null)
    )
  ) {
    throw new Error('One or more cohost groups are unavailable.');
  }

  const existingGroupIds = new Set(existing.map(cohost => cohost.group_id));
  const now = Date.now();
  for (const groupId of targetIds) {
    if (existingGroupIds.has(groupId)) continue;
    const id = crypto.randomUUID();
    await tx.mutate.event_cohost_group.insert({
      id,
      event_id: eventId,
      group_id: groupId,
      inviting_group_id: invitingGroupId,
      status: 'pending',
      created_at: now,
    });
    await notifyCohostGroup(tx, ctx.userID, id, groupId);
  }
}

export async function respondToEventCohostInvitation(
  tx: EventTransaction,
  ctx: Actor,
  id: string,
  decision: 'accept' | 'decline'
) {
  const invitation = await tx.run(zql.event_cohost_group.where('id', id).one());
  if (!invitation) throw new Error('This cohost invitation is no longer available.');

  await can(tx, ctx, { action: 'manage', resource: 'events', groupId: invitation.group_id });
  if (invitation.status === 'accepted' && decision === 'accept') return;
  if (invitation.status !== 'pending')
    throw new Error('This cohost invitation has already been accepted.');

  if (decision === 'decline') {
    await tx.mutate.event_cohost_group.delete({ id });
    await notifyCohostGroup(tx, ctx.userID, id, invitation.inviting_group_id, decision);
    return;
  }

  const event = await tx.run(zql.event.where('id', invitation.event_id).one());
  if (
    event?.group_id !== invitation.inviting_group_id ||
    !supportsEventCohosts(event.event_type) ||
    event.status === 'cancelled'
  ) {
    throw new Error('This cohost invitation is no longer available.');
  }
  await tx.mutate.event_cohost_group.update({ id, status: 'accepted' });
  await notifyCohostGroup(tx, ctx.userID, id, invitation.inviting_group_id, decision);
}

export async function removeEventCohostGroup(
  tx: EventTransaction,
  ctx: Actor,
  id: string,
  status: 'pending' | 'accepted'
) {
  const cohost = await tx.run(zql.event_cohost_group.where('id', id).one());
  if (!cohost) return;

  try {
    await can(tx, ctx, { action: 'manage', resource: 'events', eventId: cohost.event_id });
  } catch (error) {
    if (cohost.status !== 'accepted' || !isPermissionError(error)) throw error;
    await can(tx, ctx, { action: 'manage', resource: 'events', groupId: cohost.group_id });
  }
  if (cohost.status !== status) throw new Error('This cohost invitation has changed.');
  await tx.mutate.event_cohost_group.delete({ id });
  if (status === 'pending') {
    await notifyCohostGroup(tx, ctx.userID, id, cohost.group_id, 'withdraw');
  } else {
    const notified = new Set<string>();
    for (const groupId of new Set([cohost.group_id, cohost.inviting_group_id])) {
      await notifyCohostGroup(tx, ctx.userID, id, groupId, 'end', notified);
    }
  }
}
