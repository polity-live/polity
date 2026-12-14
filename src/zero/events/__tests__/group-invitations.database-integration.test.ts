import postgres from 'postgres';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import type { Transaction } from '@rocicorp/zero';
import type { Schema } from '@/zero/schema';
import { groupQueries } from '../../groups/queries';
import { PermissionError } from '../../rbac/errors';
import { eventServerMutators } from '../server-mutators';

const { fireNotification } = vi.hoisted(() => ({
  fireNotification: vi
    .fn<(name: string, payload: { eventId: string; recipientUserId?: string }) => Promise<void>>()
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

const [organizer, active, requested, pending, legacyMember, otherOwner] = Array.from(
  { length: 6 },
  () => crypto.randomUUID()
);
const userIds = [organizer, active, requested, pending, legacyMember, otherOwner];
const [host, source, empty, otherGroup] = Array.from({ length: 4 }, () => crypto.randomUUID());
const groupIds = [host, source, empty, otherGroup];
const eventIds: string[] = [];

function newEventId() {
  const id = crypto.randomUUID();
  eventIds.push(id);
  return id;
}

function createEvent(
  eventId: string,
  input: { groupId?: string; inviteGroupId?: string; eventType?: string } = {}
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
        },
        ...(input.inviteGroupId ? { invite_group_id: input.inviteGroupId } : {}),
      },
    })
  );
}

function invite(eventId: string, groupId: string, actor = organizer) {
  return transact(tx =>
    eventServerMutators.inviteGroupMembers.fn({
      tx,
      ctx: { userID: actor, email: '' },
      args: { event_id: eventId, group_id: groupId },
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

beforeAll(async () => {
  vi.stubEnv('ZERO_UPSTREAM_DB', database);
  const { dbProvider } = await import('../../db-provider');
  transact = work => dbProvider.transaction(work);
  await sql`insert into "user" ${sql(userIds.map(id => ({ id })))}`;
  await sql`insert into "group" (id, name, owner_id) values
    (${host}, 'Event host', ${organizer}), (${source}, 'Invitation group', ${organizer}),
    (${empty}, 'Empty group', ${organizer}), (${otherGroup}, 'Separate owner', ${otherOwner})`;
  await sql`insert into group_membership (group_id, user_id, status) values
    (${source}, ${organizer}, 'admin'), (${source}, ${active}, 'active'),
    (${source}, ${legacyMember}, 'member'), (${source}, ${requested}, 'active'),
    (${source}, ${pending}, 'invited')`;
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
  'creates an event with invitations independent of host %s',
  async groupId => {
    const eventId = newEventId();
    await createEvent(eventId, { groupId, inviteGroupId: source });

    expect(await sql`select group_id from event where id = ${eventId}`).toEqual([
      { group_id: groupId ?? null },
    ]);
    expect(await invitations(eventId)).toEqual(
      expect.arrayContaining([
        { user_id: organizer, status: 'active', role: 'Organizer' },
        ...[active, legacyMember, requested].map(user_id => ({
          user_id,
          status: 'invited',
          role: 'Participant',
        })),
      ])
    );
    expect(await invitations(eventId)).toHaveLength(4);
    expect(notifiedUsers(eventId)).toEqual([active, legacyMember, requested].sort());
  }
);

it('preserves requests and adds series-level invitations once across concurrent calls', async () => {
  const eventId = newEventId();
  await createEvent(eventId);
  await sql`insert into event_participant (event_id, user_id, status, instance_date) values
    (${eventId}, ${requested}, 'requested', null),
    (${eventId}, ${active}, 'active', now())`;

  await Promise.all([invite(eventId, source), invite(eventId, source)]);
  await invite(eventId, empty);

  const rows = await invitations(eventId);
  expect(rows).toHaveLength(4);
  expect(rows).toContainEqual({ user_id: requested, status: 'requested', role: null });
  expect(rows).toContainEqual({ user_id: active, status: 'invited', role: 'Participant' });
  expect(notifiedUsers(eventId)).toEqual([active, legacyMember].sort());
  expect(
    await sql`select status from event_participant where event_id = ${eventId} and instance_date is not null`
  ).toEqual([{ status: 'active' }]);
});

it('enforces both permissions and rejects other event types and cancelled events', async () => {
  const eventId = newEventId();
  await createEvent(eventId);
  await expect(invite(eventId, otherGroup)).rejects.toMatchObject<Partial<PermissionError>>({
    resource: 'groupMemberships',
  });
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
    createEvent(deniedEventId, { groupId: host, inviteGroupId: otherGroup })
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
