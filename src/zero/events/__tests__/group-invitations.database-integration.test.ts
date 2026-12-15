import postgres from 'postgres';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import type { Transaction } from '@rocicorp/zero';
import type { Schema } from '@/zero/schema';
import { groupQueries } from '../../groups/queries';
import { PermissionError } from '../../rbac/errors';
import { eventServerMutators } from '../server-mutators';
import { eventQueries } from '../queries';

const { fireNotification } = vi.hoisted(() => ({
  fireNotification: vi
    .fn<
      (
        name: string,
        payload: {
          eventId?: string;
          groupId?: string;
          decision?: string;
          recipientUserId?: string;
        }
      ) => Promise<void>
    >()
    .mockResolvedValue(undefined),
}));
vi.mock('../../server-notify', () => ({ fireNotification }));

const database =
  process.env.ZERO_UPSTREAM_DB ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
if (!['localhost', '127.0.0.1'].includes(new URL(database).hostname)) {
  throw new Error('Group invitation integration tests require a local database.');
}
const sql = postgres(database, { max: 1 });
let transact: <T>(work: (tx: Transaction<Schema>) => Promise<T>) => Promise<T>;

const [
  organizer,
  active,
  requested,
  pending,
  legacyMember,
  otherOwner,
  eventManager,
  groupManager,
] = Array.from({ length: 8 }, () => crypto.randomUUID());
const userIds = [
  organizer,
  active,
  requested,
  pending,
  legacyMember,
  otherOwner,
  eventManager,
  groupManager,
];
const [host, source, empty, otherGroup, hiddenGroup] = Array.from({ length: 5 }, () =>
  crypto.randomUUID()
);
const groupIds = [host, source, empty, otherGroup, hiddenGroup];
const eventIds: string[] = [];

function newEventId() {
  const id = crypto.randomUUID();
  eventIds.push(id);
  return id;
}

function createEvent(
  eventId: string,
  input: {
    groupId?: string;
    inviteGroupIds?: string[];
    eventType?: string;
    cohostGroupIds?: string[];
    visibility?: string;
  } = {}
) {
  return transact(tx =>
    eventServerMutators.createFull.fn({
      tx,
      ctx: { userID: organizer, email: '' },
      args: {
        event: {
          id: eventId,
          title: 'Group invitations',
          event_type: input.eventType ?? 'open',
          group_id: input.groupId ?? null,
          visibility: input.visibility ?? 'public',
        },
        ...(input.inviteGroupIds ? { invite_group_ids: input.inviteGroupIds } : {}),
        ...(input.cohostGroupIds ? { cohost_group_ids: input.cohostGroupIds } : {}),
      },
    })
  );
}

function invite(eventId: string, groups: string | string[], actor = organizer) {
  return transact(tx =>
    eventServerMutators.inviteGroupMembers.fn({
      tx,
      ctx: { userID: actor, email: '' },
      args: Array.isArray(groups)
        ? { event_id: eventId, group_ids: groups }
        : { event_id: eventId, group_id: groups },
    })
  );
}

function invitations(eventId: string) {
  return sql<{ user_id: string; status: string; role: string | null }[]>`
    select p.user_id, p.status, r.name as role
      from event_participant p
      left join event_participant_role pr on pr.event_participant_id = p.id
      left join role r on r.id = pr.role_id
     where p.event_id = ${eventId} and p.instance_date is null
  `;
}

function notifiedUsers(eventId: string) {
  return fireNotification.mock.calls
    .filter(([name, payload]) => name === 'notifyEventInvite' && payload.eventId === eventId)
    .map(([, payload]) => payload.recipientUserId)
    .sort();
}

function cohosts(eventId: string) {
  return sql<{ id: string; group_id: string; status: 'pending' | 'accepted' }[]>`
    select id, group_id, status from event_cohost_group where event_id = ${eventId}
  `;
}

function inviteCohost(eventId: string, groupId: string, userID = organizer) {
  return transact(tx =>
    eventServerMutators.inviteCohostGroup.fn({
      tx,
      ctx: { userID, email: '' },
      args: { event_id: eventId, group_id: groupId },
    })
  );
}

function inviteCohosts(eventId: string, groupIds: string[], userID = organizer) {
  return transact(tx =>
    eventServerMutators.inviteCohostGroups.fn({
      tx,
      ctx: { userID, email: '' },
      args: { event_id: eventId, group_ids: groupIds },
    })
  );
}

function respondCohost(id: string, decision: 'accept' | 'decline', userID = otherOwner) {
  return transact(tx =>
    eventServerMutators.respondToCohostInvitation.fn({
      tx,
      ctx: { userID, email: '' },
      args: { id, decision },
    })
  );
}

function groupCalendar(groupId: string, userID = otherOwner) {
  const query = eventQueries.byHostedGroupForCalendar.fn({
    args: { groupId },
    ctx: { userID, email: '' },
  });
  return transact(tx => tx.run(query));
}

async function wikiCohostGroupIds(eventId: string) {
  const query = eventQueries.wikiData.fn({
    args: { id: eventId },
    ctx: { userID: organizer, email: '' },
  });
  const [wiki] = await transact(tx => tx.run(query));
  return wiki?.cohost_groups.map(cohost => cohost.group?.id);
}

it.each(['create', 'edit'] as const)(
  'handles multiple cohost invitations from %s through acceptance and decline',
  async entry => {
    const eventId = newEventId();
    const targets = [otherGroup, source, otherGroup];
    await createEvent(eventId, {
      groupId: host,
      cohostGroupIds: entry === 'create' ? targets : undefined,
    });
    if (entry === 'edit') {
      await Promise.all([inviteCohosts(eventId, targets), inviteCohosts(eventId, targets)]);
    }
    const links = await cohosts(eventId);
    expect(links).toHaveLength(2);
    expect(links).toEqual(
      expect.arrayContaining([
        { id: expect.any(String), group_id: otherGroup, status: 'pending' },
        { id: expect.any(String), group_id: source, status: 'pending' },
      ])
    );
    const invitation = links.find(link => link.group_id === otherGroup)!;
    const declined = links.find(link => link.group_id === source)!;
    await expect(inviteCohosts(eventId, [empty], otherOwner)).rejects.toBeInstanceOf(
      PermissionError
    );
    await expect(respondCohost(invitation.id, 'accept', active)).rejects.toBeInstanceOf(
      PermissionError
    );
    expect((await groupCalendar(otherGroup)).map(event => event.id)).not.toContain(eventId);
    expect((await groupCalendar(host)).find(event => event.id === eventId)?.cohost_groups).toEqual(
      []
    );
    expect(await wikiCohostGroupIds(eventId)).toEqual([]);

    await respondCohost(invitation.id, 'accept');
    await respondCohost(declined.id, 'decline', organizer);
    expect((await groupCalendar(source)).map(event => event.id)).not.toContain(eventId);
    expect(await wikiCohostGroupIds(eventId)).toEqual([otherGroup]);
    const [hostEvents, cohostEvents, ownedEvents, participants] = await Promise.all([
      groupCalendar(host),
      groupCalendar(otherGroup),
      transact(tx =>
        tx.run(
          eventQueries.byGroupForCalendar.fn({
            args: { groupId: otherGroup },
            ctx: { userID: otherOwner, email: '' },
          })
        )
      ),
      invitations(eventId),
    ]);
    expect(hostEvents.filter(event => event.id === eventId)).toHaveLength(1);
    expect(cohostEvents.filter(event => event.id === eventId)).toHaveLength(1);
    expect(hostEvents.find(event => event.id === eventId)?.cohost_groups).toHaveLength(1);
    expect(cohostEvents.find(event => event.id === eventId)?.cohost_groups).toHaveLength(1);
    expect(ownedEvents.map(event => event.id)).not.toContain(eventId);
    expect(participants).toEqual([{ user_id: organizer, status: 'active', role: 'Organizer' }]);

    await transact(tx =>
      eventServerMutators.removeCohostGroup.fn({
        tx,
        ctx: { userID: otherOwner, email: '' },
        args: { id: invitation.id, status: 'accepted' },
      })
    );
    expect((await groupCalendar(otherGroup)).map(event => event.id)).not.toContain(eventId);
    expect((await groupCalendar(host)).find(event => event.id === eventId)?.cohost_groups).toEqual(
      []
    );
  }
);

it('allows delegated event managers to read and act on cohost invitations for their group', async () => {
  const eventId = newEventId();
  await createEvent(eventId, { groupId: host, cohostGroupIds: [otherGroup] });
  const [invitation] = await cohosts(eventId);

  const managementQuery = (userID: string) =>
    transact(tx =>
      tx.run(
        eventQueries.cohostsForGroupManagement
          .fn({ args: { groupId: otherGroup }, ctx: { userID, email: '' } })
          .related('event')
          .related('inviting_group')
      )
    );
  expect((await managementQuery(eventManager)).find(row => row.id === invitation.id)).toMatchObject(
    {
      event: { id: eventId },
      inviting_group: { id: host },
    }
  );
  expect((await managementQuery(groupManager)).map(row => row.id)).not.toContain(invitation.id);
  await expect(respondCohost(invitation.id, 'accept', groupManager)).rejects.toBeInstanceOf(
    PermissionError
  );
  await expect(respondCohost(invitation.id, 'decline', groupManager)).rejects.toBeInstanceOf(
    PermissionError
  );
  await respondCohost(invitation.id, 'accept', eventManager);
  expect((await managementQuery(eventManager)).find(row => row.id === invitation.id)?.status).toBe(
    'accepted'
  );

  const endCohosting = (userID: string) =>
    transact(tx =>
      eventServerMutators.removeCohostGroup.fn({
        tx,
        ctx: { userID, email: '' },
        args: { id: invitation.id, status: 'accepted' },
      })
    );
  await expect(endCohosting(groupManager)).rejects.toBeInstanceOf(PermissionError);
  await endCohosting(eventManager);
  expect(await cohosts(eventId)).toEqual([]);
});

it('sends cohost withdrawal and end notices to the responsible groups once', async () => {
  const eventId = newEventId();
  await createEvent(eventId, { groupId: host, cohostGroupIds: [otherGroup, source] });
  const invitations = await cohosts(eventId);
  const withdrawn = invitations.find(link => link.group_id === otherGroup)!;
  const accepted = invitations.find(link => link.group_id === source)!;
  await respondCohost(accepted.id, 'accept', organizer);
  fireNotification.mockClear();

  const remove = (id: string, status: 'pending' | 'accepted') =>
    transact(tx =>
      eventServerMutators.removeCohostGroup.fn({
        tx,
        ctx: { userID: organizer, email: '' },
        args: { id, status },
      })
    );
  await remove(withdrawn.id, 'pending');
  await remove(accepted.id, 'accepted');
  await remove(accepted.id, 'accepted');

  const deliveries = (decision: string) =>
    fireNotification.mock.calls
      .filter(
        ([name, payload]) => name === 'notifyEventCohostInvitation' && payload.decision === decision
      )
      .map(([, payload]) => [payload.groupId, payload.recipientUserId]);
  expect(deliveries('withdraw')).toHaveLength(3);
  expect(deliveries('withdraw')).toEqual(
    expect.arrayContaining([
      [otherGroup, undefined],
      [otherGroup, otherOwner],
      [otherGroup, eventManager],
    ])
  );
  expect(deliveries('end')).toHaveLength(2);
  expect(deliveries('end')).toEqual(
    expect.arrayContaining([
      [host, undefined],
      [source, undefined],
    ])
  );
});

it('only projects confirmed cohosts that the group calendar viewer can discover', async () => {
  const eventId = newEventId();
  await createEvent(eventId, { groupId: host, cohostGroupIds: [hiddenGroup] });
  const [invitation] = await cohosts(eventId);
  await respondCohost(invitation.id, 'accept');
  await sql`update "group" set visibility = 'private' where id = ${hiddenGroup}`;

  expect(
    (await groupCalendar(host, active)).find(event => event.id === eventId)?.cohost_groups
  ).toEqual([]);
  expect(
    (await groupCalendar(host, otherOwner)).find(event => event.id === eventId)?.cohost_groups
  ).toHaveLength(1);
  expect(
    (await groupCalendar(hiddenGroup, otherOwner)).find(event => event.id === eventId)
      ?.cohost_groups
  ).toHaveLength(1);
});

it.each(['create', 'edit'] as const)(
  'rejects all cohost invitations when a batch from %s contains an unavailable group',
  async entry => {
    const eventId = newEventId();
    const targets = [otherGroup, crypto.randomUUID()];

    if (entry === 'edit') {
      await createEvent(eventId, { groupId: host });
      await expect(inviteCohosts(eventId, targets)).rejects.toThrow(
        'cohost groups are unavailable'
      );
    } else {
      await expect(
        createEvent(eventId, { groupId: host, cohostGroupIds: targets })
      ).rejects.toThrow('cohost groups are unavailable');
      expect(await sql`select id from event where id = ${eventId}`).toEqual([]);
    }
    expect(await cohosts(eventId)).toEqual([]);
  }
);

it('keeps private events out of cohost calendars for viewers without event access', async () => {
  const eventId = newEventId();
  await createEvent(eventId, { groupId: host, eventType: 'on_invite', visibility: 'private' });
  await inviteCohost(eventId, otherGroup);
  const [invitation] = await cohosts(eventId);

  const managementQuery = (userID: string) =>
    transact(tx =>
      tx.run(
        eventQueries.cohostsForGroupManagement
          .fn({ args: { groupId: otherGroup }, ctx: { userID, email: '' } })
          .related('event')
          .related('inviting_group')
      )
    );
  expect((await managementQuery(otherOwner)).find(link => link.id === invitation.id)).toMatchObject(
    {
      event: { id: eventId, title: 'Group invitations' },
      inviting_group: { id: host, name: 'Event host' },
    }
  );
  expect((await managementQuery(active)).map(link => link.id)).not.toContain(invitation.id);

  await respondCohost(invitation.id, 'decline');
  await inviteCohost(eventId, otherGroup);
  const [newInvitation] = await cohosts(eventId);
  expect(newInvitation.id).not.toBe(invitation.id);
  await expect(respondCohost(invitation.id, 'accept')).rejects.toThrow('no longer available');
  await respondCohost(newInvitation.id, 'accept');

  expect((await groupCalendar(otherGroup)).map(event => event.id)).not.toContain(eventId);
  expect((await groupCalendar(otherGroup, organizer)).map(event => event.id)).toContain(eventId);
});

it('closes pending cohost invitations when an event is cancelled', async () => {
  const eventId = newEventId();
  await createEvent(eventId, { groupId: host, cohostGroupIds: [source, otherGroup] });
  const links = await cohosts(eventId);
  const accepted = links.find(link => link.group_id === otherGroup)!;
  const pending = links.find(link => link.group_id === source)!;
  await respondCohost(accepted.id, 'accept');

  await transact(tx =>
    eventServerMutators.cancel.fn({
      tx,
      ctx: { userID: organizer, email: '' },
      args: { id: eventId, cancel_reason: 'Cancelled' },
    })
  );
  expect(await cohosts(eventId)).toEqual([{ ...accepted, status: 'accepted' }]);
  await expect(respondCohost(pending.id, 'accept', organizer)).rejects.toThrow(
    'no longer available'
  );
});

beforeAll(async () => {
  vi.stubEnv('ZERO_UPSTREAM_DB', database);
  const { dbProvider } = await import('../../db-provider');
  transact = work => dbProvider.transaction(work);
  await sql`insert into "user" ${sql(userIds.map(id => ({ id })))}`;
  await sql`insert into "group" (id, name, owner_id) values
    (${host}, 'Event host', ${organizer}), (${source}, 'Invitation group', ${organizer}),
    (${empty}, 'Empty group', ${organizer}), (${otherGroup}, 'Separate owner', ${otherOwner}),
    (${hiddenGroup}, 'Hidden cohost', ${otherOwner})`;
  await sql`insert into group_membership (group_id, user_id, status) values
    (${source}, ${organizer}, 'admin'), (${source}, ${active}, 'active'),
    (${source}, ${legacyMember}, 'member'), (${source}, ${requested}, 'active'),
    (${source}, ${pending}, 'invited'), (${host}, ${active}, 'active'),
    (${host}, ${pending}, 'active')`;
  for (const [userId, resource] of [
    [eventManager, 'events'],
    [groupManager, 'groups'],
  ] as const) {
    const roleId = crypto.randomUUID();
    const membershipId = crypto.randomUUID();
    await sql`insert into role (id, name, scope, group_id) values (${roleId}, ${resource}, 'group', ${otherGroup})`;
    await sql`insert into action_right (role_id, group_id, action, resource) values (${roleId}, ${otherGroup}, 'manage', ${resource})`;
    await sql`insert into group_membership (id, group_id, user_id, status) values (${membershipId}, ${otherGroup}, ${userId}, 'active')`;
    await sql`insert into group_membership_role (group_membership_id, role_id, group_id) values (${membershipId}, ${roleId}, ${otherGroup})`;
  }
});

afterAll(async () => {
  try {
    await sql`delete from event where id = any(${eventIds}::uuid[])`;
    await sql`delete from "group" where id in ${sql(groupIds)}`;
    await sql`delete from "user" where id in ${sql(userIds)}`;
  } finally {
    vi.unstubAllEnvs();
    await sql.end();
  }
});

it('lists groups for which the organizer can manage memberships', async () => {
  const groups = await transact(tx =>
    tx.run(
      groupQueries.groupsWithMembershipManagement.fn({
        ctx: { userID: organizer, email: '' },
        args: {},
      })
    )
  );
  expect(groups.map(group => group.id)).toEqual([empty, host, source]);
});

it.each([undefined, host])(
  'creates an event with multiple group invitations independent of host %s',
  async groupId => {
    const eventId = newEventId();
    await createEvent(eventId, { groupId, inviteGroupIds: [source, host, source] });

    expect(await sql`select group_id from event where id = ${eventId}`).toEqual([
      { group_id: groupId ?? null },
    ]);
    expect(await invitations(eventId)).toEqual(
      expect.arrayContaining([
        { user_id: organizer, status: 'active', role: 'Organizer' },
        ...[active, legacyMember, requested, pending].map(user_id => ({
          user_id,
          status: 'invited',
          role: 'Participant',
        })),
      ])
    );
    expect(await invitations(eventId)).toHaveLength(5);
    expect(notifiedUsers(eventId)).toEqual([active, legacyMember, requested, pending].sort());
  }
);

it('preserves requests and adds series-level invitations once across concurrent calls', async () => {
  const eventId = newEventId();
  await createEvent(eventId);
  await sql`insert into event_participant (event_id, user_id, status, instance_date) values
    (${eventId}, ${requested}, 'requested', null),
    (${eventId}, ${active}, 'active', now())`;

  await Promise.all([invite(eventId, [source, host]), invite(eventId, source)]);
  await invite(eventId, empty);

  const rows = await invitations(eventId);
  expect(rows).toHaveLength(5);
  expect(rows).toContainEqual({ user_id: requested, status: 'requested', role: null });
  expect(rows).toContainEqual({ user_id: active, status: 'invited', role: 'Participant' });
  expect(notifiedUsers(eventId)).toEqual([active, legacyMember, pending].sort());
  expect(
    await sql`select status from event_participant where event_id = ${eventId} and instance_date is not null`
  ).toEqual([{ status: 'active' }]);
});

it('enforces both permissions and rejects other event types and cancelled events', async () => {
  const eventId = newEventId();
  await createEvent(eventId);
  await expect(invite(eventId, [source, otherGroup])).rejects.toMatchObject<
    Partial<PermissionError>
  >({ resource: 'groupMemberships' });
  expect(await invitations(eventId)).toEqual([
    { user_id: organizer, status: 'active', role: 'Organizer' },
  ]);
  await expect(invite(eventId, otherGroup, otherOwner)).rejects.toMatchObject<
    Partial<PermissionError>
  >({ action: 'manage_participants' });
  const closedEventId = newEventId();
  await createEvent(closedEventId, { eventType: 'on_invite' });
  await expect(invite(closedEventId, source)).rejects.toThrow(
    'Group invitations require an open event'
  );
  await sql`update event set status = 'cancelled' where id = ${eventId}`;
  await expect(invite(eventId, source)).rejects.toThrow('Group invitations require an open event');
  expect(notifiedUsers(eventId)).toEqual([]);
  expect(notifiedUsers(closedEventId)).toEqual([]);
});

it('rolls back creation and sends no invitations when the transaction fails', async () => {
  const deniedEventId = newEventId();
  await expect(
    createEvent(deniedEventId, { groupId: host, inviteGroupIds: [source, otherGroup] })
  ).rejects.toThrow();
  expect(await sql`select id from event where id = ${deniedEventId}`).toEqual([]);
  expect(fireNotification.mock.calls).not.toContainEqual([
    'notifyGroupEventAssigned',
    expect.objectContaining({ eventId: deniedEventId }),
  ]);

  const failedEventId = newEventId();
  await expect(
    transact(async tx => {
      await eventServerMutators.createFull.fn({
        tx,
        ctx: { userID: organizer, email: '' },
        args: {
          event: {
            id: failedEventId,
            title: 'Failed creation',
            event_type: 'open',
            group_id: null,
          },
          invite_group_id: source,
        },
      });
      throw new Error('Simulated transaction failure');
    })
  ).rejects.toThrow('Simulated transaction failure');

  expect(await sql`select id from event where id = ${failedEventId}`).toEqual([]);
  expect(await invitations(failedEventId)).toEqual([]);
  expect(notifiedUsers(failedEventId)).toEqual([]);
});
