import assert from 'node:assert/strict';
import { queries } from '../../../src/zero/queries';
import { zql } from '../../../src/zero/schema';
import type { MutationCase } from './mutation-case-types';
import { reviewedRowMutationCases } from './mutation-cases-core';
import { MutationFixtures, mutationFixtureID } from './mutation-fixtures';
import {
  cleanupGovernanceNotifications,
  eventAdminFixture,
  groupAdminFixture,
  verifyGovernanceNotificationsRestored,
} from './mutation-governance-fixtures';

const updatedAt = new Date('2026-01-01T00:00:00Z');

function agendaBatchCases() {
  return (['appendBatch', 'saveBatch'] as const).flatMap(operation => {
    const append = operation === 'appendBatch';
    const query = 'events.agendaItemsFull';
    return reviewedRowMutationCases(
      `agendas.${operation}`,
      {
        query,
        oracle: append ? 'Append a discussion item' : 'Update a discussion in the snapshot',
      },
      (ctx, id) => {
        const eventID = mutationFixtureID(ctx.id, 'event');
        const itemID = id('row');
        const title = 'Reviewed agenda topic';
        const before = {
          event_id: eventID,
          creator_id: ctx.ownerID,
          title: 'Original agenda topic',
          type: 'discussion',
          status: 'pending',
          order_index: 0,
          updated_at: updatedAt,
        };
        const item = {
          id: itemID,
          type: 'discussion',
          title,
          duration: 15,
          ballot_id: id('unused-ballot'),
          choice_ids: [id('unused-choice-1'), id('unused-choice-2'), id('unused-choice-3')],
        };
        return {
          table: 'agenda_item',
          query,
          request: queries.events.agendaItemsFull({ eventId: eventID }),
          initial: append ? undefined : before,
          args: append
            ? { event_id: eventID, items: [item] }
            : {
                event_id: eventID,
                snapshot: [{ id: itemID, updated_at: updatedAt.getTime() }],
                added: [],
                updated: [{ id: itemID, title }],
                deleted: [],
              },
          expected: { event_id: eventID, title, type: 'discussion' },
          setup: async f => {
            await eventAdminFixture(f, ctx);
          },
        };
      }
    );
  });
}

function linkAgendaAmendmentCases() {
  const query = 'events.agendaItemDetail';
  return reviewedRowMutationCases(
    'agendas.linkAmendment',
    { query, oracle: 'Link a readable amendment to both the pending agenda item and its vote' },
    (ctx, id) => {
      const eventID = mutationFixtureID(ctx.id, 'event');
      const itemID = id('row');
      const amendmentID = id('amendment');
      const voteID = id('vote');
      return {
        table: 'agenda_item',
        query,
        request: queries.events.agendaItemDetail({ id: itemID }),
        initial: {
          event_id: eventID,
          creator_id: ctx.ownerID,
          title: 'Reviewed vote',
          type: 'vote',
          status: 'pending',
          amendment_id: null,
        },
        args: { agenda_item_id: itemID, amendment_id: amendmentID },
        expected: { amendment_id: amendmentID },
        setup: async f => {
          await eventAdminFixture(f, ctx);
          await f.insert('amendment', {
            id: amendmentID,
            title: 'Reviewed amendment',
            created_by_id: ctx.ownerID,
            visibility: 'public',
          });
        },
        afterSetup: async f => {
          await f.insert('vote', {
            id: voteID,
            agenda_item_id: itemID,
            purpose: 'closing',
            status: 'pending',
            visibility: 'public',
          });
        },
        verifyAdditional: (f, successful) =>
          f.expect('vote', voteID, { amendment_id: successful ? amendmentID : null }),
      };
    }
  );
}

function pendingCohostCases() {
  const query = 'events.cohostsForEventManagement';
  return (['respondToCohostInvitation', 'removeCohostGroup'] as const).flatMap(operation => {
    const accept = operation === 'respondToCohostInvitation';
    return reviewedRowMutationCases(
      `events.${operation}`,
      { query, oracle: accept ? 'Accept a pending co-host invitation' : 'Withdraw an invitation' },
      (ctx, id) => {
        const eventID = mutationFixtureID(ctx.id, 'event');
        const host = mutationFixtureID(ctx.id, 'primary-group');
        const cohost = mutationFixtureID(ctx.id, 'cohost-group');
        const invitation = {
          event_id: eventID,
          group_id: cohost,
          inviting_group_id: host,
          status: 'pending',
          created_at: updatedAt,
        };
        return {
          table: 'event_cohost_group',
          query,
          request: queries.events.cohostsForEventManagement({ eventId: eventID }),
          initial: invitation,
          args: accept
            ? { id: id('row'), decision: 'accept' }
            : { id: id('row'), status: 'pending' },
          expected: accept ? { status: 'accepted', group_id: cohost } : null,
          setup: async f => {
            await groupAdminFixture(f, ctx, 'primary-group');
            await groupAdminFixture(f, ctx, 'cohost-group');
            await eventAdminFixture(f, ctx);
            await f.update('event', eventID, { group_id: host, event_type: 'open' });
          },
        };
      }
    );
  });
}

function eventInvitationCases(): MutationCase[] {
  return (['inviteCohostGroup', 'inviteCohostGroups', 'inviteGroupMembers'] as const).flatMap(
    operation => {
      const inviteMembers = operation === 'inviteGroupMembers';
      const query = inviteMembers
        ? 'events.participantsWithUserAndRole'
        : 'events.cohostsForEventManagement';
      return ['owner', 'outsider', 'anonymous'].map(actor => ({
        name: `events.${operation}`,
        variant: actor === 'owner' ? 'authorized' : `${actor}-denied`,
        actor,
        outcome: actor === 'owner' ? 'success' : 'server-error',
        ...(actor === 'owner' ? {} : { error: 'permission_denied' }),
        observer: { query },
        specification: {
          query,
          oracle: 'Exact invitation targets and status, or an unchanged roster on denial',
        },
        async prepare(ctx) {
          const f = new MutationFixtures(ctx.sql);
          const host = await groupAdminFixture(f, ctx, 'primary-group');
          const group = await groupAdminFixture(f, ctx, 'invited-group');
          const groups =
            operation === 'inviteCohostGroups'
              ? [group, await groupAdminFixture(f, ctx, 'second-invited-group')]
              : [group];
          const event = await eventAdminFixture(f, ctx);
          await f.update('event', event.id, { group_id: host, event_type: 'open' });
          if (inviteMembers) {
            await f.insert('group_membership', {
              id: mutationFixtureID(ctx.id, 'invited-member'),
              user_id: ctx.outsiderID,
              group_id: group,
              status: 'active',
            });
          }
          const table = inviteMembers ? 'event_participant' : 'event_cohost_group';
          await f.trackScope(table, 'event_id', event.id);
          await f.trackScope('event_activity', 'event_id', event.id);
          await f.sealScopes();
          const subject = inviteMembers ? 'user_id' : 'group_id';
          const status = inviteMembers ? 'invited' : 'pending';
          const expected = actor === 'owner' ? (inviteMembers ? [ctx.outsiderID] : groups) : [];
          const matches = (data: unknown, targetIDs: string[]) => {
            const rows = Array.isArray(data) ? data : [];
            const actual = rows.filter(row => row.status === status).map(row => row[subject]);
            return actual.length === targetIDs.length && targetIDs.every(id => actual.includes(id));
          };
          return {
            args:
              operation === 'inviteCohostGroups'
                ? { event_id: event.id, group_ids: groups }
                : { event_id: event.id, group_id: group },
            observe: {
              request: inviteMembers
                ? queries.events.participantsWithUserAndRole({ eventId: event.id })
                : queries.events.cohostsForEventManagement({ eventId: event.id }),
              before: data => matches(data, []),
              after: data => matches(data, expected),
            },
            verify: async () => {
              const rows =
                await ctx.sql`select * from ${ctx.sql(table)} where event_id = ${event.id}`;
              assert.ok(
                matches(Array.from(rows), expected),
                'Expected only the reviewed invitations'
              );
              if (actor !== 'owner') await f.verifyScopesUnchanged();
            },
            restore: async () => {
              await cleanupGovernanceNotifications(ctx, [event.id, ...groups]);
              await f.restore();
            },
            verifyRestored: async () => {
              await f.verifyRestored();
              await verifyGovernanceNotificationsRestored(ctx, [event.id, ...groups]);
            },
          };
        },
      }));
    }
  );
}

function offlineTallyCases(): MutationCase[] {
  return ['owner', 'outsider', 'anonymous'].map(actor => ({
    name: 'agendas.saveOfflineTally',
    variant: actor === 'owner' ? 'authorized' : `${actor}-denied`,
    actor,
    outcome: actor === 'owner' ? 'success' : 'server-error',
    ...(actor === 'owner' ? {} : { error: 'permission_denied' }),
    observer: { query: 'votes.byId' },
    specification: {
      oracle: 'Save the reviewed indicative tally within the offline electorate cap',
      fixture: 'An indicative named vote with one choice and two offline voters',
    },
    async prepare(ctx) {
      const f = new MutationFixtures(ctx.sql);
      const event = await eventAdminFixture(f, ctx);
      const id = (label: string) => mutationFixtureID(ctx.id, label);
      const agendaID = id('agenda');
      const voteID = id('vote');
      const choiceID = id('choice');
      await f.insert('agenda_item', {
        id: agendaID,
        event_id: event.id,
        creator_id: ctx.ownerID,
        title: 'Reviewed offline vote',
        type: 'vote',
      });
      await f.insert('vote', {
        id: voteID,
        agenda_item_id: agendaID,
        purpose: 'closing',
        status: 'indicative',
        ballot_visibility: 'named',
        visibility: 'public',
        electorate_snapshotted_at: new Date(),
        offline_electorate_size: 2,
      });
      await f.insert('vote_choice', {
        id: choiceID,
        vote_id: voteID,
        label: 'Yes',
        order_index: 0,
      });
      await f.trackScope('vote_offline_tally', 'vote_id', voteID);
      await f.sealScopes();
      const hasTally = (data: unknown, present: boolean) => {
        const vote = data as {
          id?: string;
          offline_tallies?: { choice_id: string; count: number }[];
        } | null;
        return (
          vote?.id === voteID &&
          Boolean(
            vote.offline_tallies?.some(tally => tally.choice_id === choiceID && tally.count === 2)
          ) === present
        );
      };
      return {
        args: { kind: 'vote', ballot_id: voteID, phase: 'indicative', counts: { [choiceID]: 2 } },
        observe: {
          request: queries.votes.byId({ id: voteID }),
          before: data => hasTally(data, false),
          after: data => hasTally(data, actor === 'owner'),
        },
        verify: async () => {
          const rows = await ctx.sql`select choice_id, count, phase, updated_by_id
            from vote_offline_tally where vote_id = ${voteID}`;
          assert.deepEqual(
            Array.from(rows),
            actor === 'owner'
              ? [{ choice_id: choiceID, count: 2, phase: 'indicative', updated_by_id: ctx.ownerID }]
              : []
          );
        },
        restore: () => f.restore(),
        verifyRestored: () => f.verifyRestored(),
      };
    },
  }));
}

function roleHolderCases(): MutationCase[] {
  return ['owner', 'outsider', 'anonymous'].map(actor => ({
    name: 'groups.assignRoleHolder',
    variant: actor === 'owner' ? 'authorized' : `${actor}-denied`,
    actor,
    outcome: actor === 'owner' ? 'success' : actor === 'outsider' ? 'server-error' : 'client-error',
    ...(actor === 'owner'
      ? {}
      : { error: actor === 'outsider' ? 'permission_denied' : 'mutation_server_failed' }),
    observer: { query: 'groups.wikiRoleProjection' },
    specification: {
      oracle: 'Close the previous holder and insert the appointed holder atomically',
    },
    async prepare(ctx) {
      const f = new MutationFixtures(ctx.sql);
      const group = await groupAdminFixture(f, ctx);
      const role = mutationFixtureID(ctx.id, 'appointed-role');
      const previous = mutationFixtureID(ctx.id, 'previous-holder');
      const next = mutationFixtureID(ctx.id, 'appointed-holder');
      await f.insert('role', {
        id: role,
        group_id: group,
        scope: 'group',
        name: 'Reviewed role',
        assignment_mode: 'assigned',
      });
      await f.insert('role_holder_history', {
        id: previous,
        role_id: role,
        user_id: ctx.ownerID,
        start_date: updatedAt,
        reason: 'appointed',
      });
      await f.track('role_holder_history', next);
      const groupQuery = queries.groups.wikiRoleProjection({ groupId: group });
      interface History {
        id: string;
        user_id: string;
      }
      const hasCurrentHolder = (data: unknown, id: string, userID: string) =>
        (data as { roles: { id: string; holder_history: History[] }[] }[] | undefined)
          ?.flatMap(row => row.roles)
          .find(row => row.id === role)
          ?.holder_history.some(holder => holder.id === id && holder.user_id === userID) === true;
      const before = (data: unknown) =>
        hasCurrentHolder(data, previous, ctx.ownerID) &&
        !hasCurrentHolder(data, next, ctx.outsiderID);
      const member = mutationFixtureID(ctx.id, 'ordinary-member');
      if (actor === 'outsider') {
        await f.insert('group_membership', {
          id: member,
          group_id: group,
          user_id: ctx.outsiderID,
          status: 'active',
          source: 'direct',
          visibility: 'public',
        });
        await f.insert('group_membership_role', {
          id: mutationFixtureID(ctx.id, 'ordinary-membership-role'),
          group_membership_id: member,
          role_id: role,
        });
      }
      return {
        args: { id: next, role_id: role, user_id: ctx.outsiderID, reason: 'appointed' },
        observe: {
          request: groupQuery,
          before,
          after: data =>
            actor === 'owner'
              ? !hasCurrentHolder(data, previous, ctx.ownerID) &&
                hasCurrentHolder(data, next, ctx.outsiderID)
              : before(data),
        },
        writerPreloads:
          actor === 'outsider'
            ? [
                {
                  request: queries.groups.memberships({ groupId: group }),
                  before: data =>
                    (data as { id: string; membership_roles: { role_id: string }[] }[]).some(
                      row =>
                        row.id === member &&
                        row.membership_roles.some(link => link.role_id === role)
                    ),
                },
              ]
            : [],
        verifyRollback: async writer => {
          const local = writer as {
            run: (query: unknown, options: { type: 'unknown' }) => Promise<unknown>;
          };
          const rows = await local.run(zql.role_holder_history.where('id', next), {
            type: 'unknown',
          });
          assert.deepEqual(rows, [], 'Rejected role assignment leaves no optimistic holder');
        },
        verify: async () => {
          if (actor === 'owner') {
            const [former] = await f.rows('role_holder_history', previous);
            await f.expect('role_holder_history', next, {
              user_id: ctx.outsiderID,
              end_date: null,
              start_date: former.end_date,
              reason: 'appointed',
            });
            assert.ok(former.end_date instanceof Date);
          } else {
            await f.expect('role_holder_history', previous, { end_date: null });
            await f.expect('role_holder_history', next, null);
          }
        },
        restore: async () => {
          await cleanupGovernanceNotifications(ctx, [group]);
          await f.restore();
        },
        verifyRestored: async () => {
          await f.verifyRestored();
          await verifyGovernanceNotificationsRestored(ctx, [group]);
        },
      };
    },
  }));
}

export function eventManagementMutationCases(): MutationCase[] {
  return [
    ...agendaBatchCases(),
    ...linkAgendaAmendmentCases(),
    ...pendingCohostCases(),
    ...eventInvitationCases(),
    ...offlineTallyCases(),
    ...roleHolderCases(),
  ];
}
