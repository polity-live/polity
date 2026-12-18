import { defineMutator } from '@rocicorp/zero';
import {
  createAgendaItemSchema,
  createAgendaItemFullMutatorSchema,
  updateAgendaItemSchema,
  deleteAgendaItemSchema,
  reorderAgendaItemsSchema,
  createSpeakerListSchema,
  deleteSpeakerListSchema,
  saveOfflineTallySchema,
  createAgendaItemChangeRequestSchema,
  updateAgendaItemChangeRequestSchema,
  deleteAgendaItemChangeRequestSchema,
  reorderAgendaItemChangeRequestsSchema,
  initializeChangeRequestVotingSchema,
  ensureEventSuggestionChangeRequestVotesSchema,
  processCRVoteResultSchema,
  linkAgendaAmendmentSchema,
} from './schema';
import {
  appendAgendaBatchSchema,
  compareAgendaBatchOrder,
  saveAgendaBatchSchema,
  type AgendaBatchItem,
  type SaveAgendaBatchInput,
} from './batch-schema';
import { STANDARD_AGENDA_VOTE_CHOICES, VOTE_PHASE, VOTE_PURPOSE } from '../votes/vote-workflow';
import { voteSharedMutators } from '../votes/shared-mutators';
import { electionSharedMutators } from '../elections/shared-mutators';
import {
  defaultElectionBallotVisibility,
  defaultVoteBallotVisibility,
} from '../shared/ballotVisibility';
import { throwAppError } from '@/features/shared/errors/app-error';
import { getAgendaRuntimeStatus } from '@/features/agendas/logic/getAgendaRuntimeStatus';
import { appendEntityActivity, buildActivityChanges } from '../activity/shared';
import { z } from 'zod';
import { can } from '../rbac/can';
import { applyUserQueryAccess } from '../rbac/query-access';
import { denyPublicApiMutation, requireAuthenticated } from '../rbac/authorize';
import { PermissionError } from '../rbac/errors';
import type { ActionType } from '../rbac/types';
import { zql } from '../schema';
import {
  getGenderQuotaErrorMessage,
  validateSpeakerGenderQuota,
} from '@/features/agendas/logic/speakerListGenderQuota';

type AgendaTx = Parameters<typeof can>[0];
type AgendaCtx = Parameters<typeof can>[1];

export async function insertAgendaBatch(
  tx: AgendaTx,
  ctx: Parameters<typeof voteSharedMutators.createVote.fn>[0]['ctx'],
  eventId: string,
  items: AgendaBatchItem[]
) {
  const existing = await tx.run(zql.agenda_item.where('event_id', eventId));
  const existingById = new Map(existing.map(item => [item.id, item]));
  let order = existing.reduce((highest, item) => Math.max(highest, item.order_index ?? 0), 0);
  const added: AgendaBatchItem[] = [];

  for (const item of items) {
    const saved = existingById.get(item.id);
    if (saved) {
      if (saved.creator_id !== ctx.userID) throwAppError('validation_failed');
      continue;
    }

    const votable = item.type === 'vote' || item.type === 'election';
    await agendaSharedMutators.createAgendaItem.fn({
      tx,
      ctx,
      args: {
        id: item.id,
        event_id: eventId,
        amendment_id: null,
        title: item.title,
        description: '',
        type: item.type,
        order_index: ++order,
        duration: item.duration,
        status: 'pending',
        forwarding_status: '',
        scheduled_time: '',
        start_time: 0,
        end_time: 0,
        activated_at: 0,
        completed_at: 0,
        majority_type: votable ? 'simple' : null,
        time_limit: null,
        voting_phase: votable ? 'indicative' : null,
      },
    });

    const ballot = {
      id: item.ballot_id,
      title: item.title,
      description: null,
      status: VOTE_PHASE.pending,
      majority_type: 'simple',
      closing_duration_seconds: null,
      closing_end_time: 0,
      visibility: 'public',
      agenda_item_id: item.id,
      offline_electorate_size: 0,
    };

    if (item.type === 'vote') {
      await voteSharedMutators.createVote.fn({
        tx,
        ctx,
        args: {
          ...ballot,
          purpose: VOTE_PURPOSE.closing,
          closing_type: 'moderator',
          ballot_visibility: defaultVoteBallotVisibility,
          amendment_id: null,
        },
      });
      for (const [index, id] of item.choice_ids.entries()) {
        await voteSharedMutators.createVoteChoice.fn({
          tx,
          ctx,
          args: {
            id,
            vote_id: item.ballot_id,
            label: STANDARD_AGENDA_VOTE_CHOICES[index],
            order_index: index + 1,
          },
        });
      }
    }

    if (item.type === 'election') {
      await electionSharedMutators.createElection.fn({
        tx,
        ctx,
        args: {
          ...ballot,
          closing_type: null,
          ballot_visibility: defaultElectionBallotVisibility,
          role_id: null,
          election_mode: 'single',
          seat_count: 1,
          max_votes: 1,
        },
      });
    }
    added.push(item);
  }
  return added;
}

export async function saveEventAgendaBatch(
  tx: AgendaTx,
  ctx: Parameters<typeof voteSharedMutators.createVote.fn>[0]['ctx'],
  args: SaveAgendaBatchInput
) {
  const eventId = args.event_id;
  if (!args.added.length && !args.updated.length && !args.deleted.length && !args.order) {
    throwAppError('validation_failed');
  }
  if (args.added.length) await can(tx, ctx, { action: 'create', resource: 'agendaItems', eventId });
  if (args.updated.length)
    await can(tx, ctx, { action: 'update', resource: 'agendaItems', eventId });
  if (args.deleted.length)
    await can(tx, ctx, { action: 'delete', resource: 'agendaItems', eventId });
  if (args.order) await can(tx, ctx, { action: 'manage', resource: 'agendaItems', eventId });

  const [event, eventRows] = await Promise.all([
    tx.run(zql.event.where('id', eventId).one()),
    tx.run(zql.agenda_item.where('event_id', eventId)),
  ]);
  if (!event || event.status === 'cancelled') throwAppError('validation_failed');

  const existing = [...eventRows].sort(compareAgendaBatchOrder);
  if (
    existing.length !== args.snapshot.length ||
    existing.some((row, index) => {
      const snapshot = args.snapshot[index];
      return row.id !== snapshot.id || row.updated_at !== snapshot.updated_at;
    })
  ) {
    if (tx.location === 'client') return;
    throwAppError('event_agenda_changed');
  }

  const byId = new Map(existing.map(row => [row.id, row]));
  const affected = [...args.updated.map(row => row.id), ...args.deleted];
  const addedIds = args.added.map(row => row.id);
  if (
    new Set(affected).size !== affected.length ||
    affected.some(id => !byId.has(id)) ||
    addedIds.some(id => byId.has(id))
  ) {
    throwAppError('validation_failed');
  }

  const deletedIds = new Set(args.deleted);
  const remaining = existing.filter(row => !deletedIds.has(row.id));
  const inUse = new Set(
    existing
      .filter(row => {
        const status = getAgendaRuntimeStatus({
          ...row,
          currentAgendaItemId: event.current_agenda_item_id,
        });
        return status === 'in-progress' || status === 'completed';
      })
      .map(row => row.id)
  );
  if (args.deleted.some(id => inUse.has(id))) {
    if (tx.location === 'client') return;
    throwAppError('event_agenda_delete_blocked');
  }

  if (args.order) {
    const expected = new Set([...remaining.map(row => row.id), ...addedIds]);
    if (
      args.order.length !== expected.size ||
      new Set(args.order).size !== args.order.length ||
      args.order.some(id => !expected.has(id))
    ) {
      throwAppError('validation_failed');
    }

    let segment = 0;
    const segments = new Map(
      remaining.map(row => [row.id, inUse.has(row.id) ? ++segment : segment])
    );
    const lastSegment = segment;
    segment = 0;
    for (const id of args.order) {
      if (inUse.has(id)) segment++;
      if ((segments.get(id) ?? lastSegment) !== segment) {
        if (tx.location === 'client') return;
        throwAppError('event_agenda_changed');
      }
    }
  }

  if (args.deleted.length) {
    const [votes, elections, notes] = await Promise.all([
      tx.run(zql.vote.where('agenda_item_id', 'IN', args.deleted)),
      tx.run(zql.election.where('agenda_item_id', 'IN', args.deleted)),
      tx.run(
        zql.event_protocol_note
          .where('event_id', eventId)
          .where('agenda_item_id', 'IN', args.deleted)
          .limit(1)
      ),
    ]);
    if (
      notes.length ||
      [...votes, ...elections].some(
        ballot => ballot.status !== VOTE_PHASE.pending || ballot.electorate_snapshotted_at
      )
    ) {
      if (tx.location === 'client') return;
      throwAppError('event_agenda_delete_blocked');
    }
    for (const vote of votes)
      await voteSharedMutators.deleteVote.fn({ tx, ctx, args: { id: vote.id } });
    for (const election of elections)
      await electionSharedMutators.deleteElection.fn({ tx, ctx, args: { id: election.id } });
    for (const id of args.deleted)
      await agendaSharedMutators.deleteAgendaItem.fn({ tx, ctx, args: { id } });
  }

  for (const argsUpdate of args.updated)
    await agendaSharedMutators.updateAgendaItem.fn({ tx, ctx, args: argsUpdate });

  const added = args.added.length ? await insertAgendaBatch(tx, ctx, eventId, args.added) : [];
  if (args.order) {
    await agendaSharedMutators.reorderAgendaItems.fn({
      tx,
      ctx,
      args: { items: args.order.map((id, index) => ({ id, order_index: index + 1 })) },
    });
  }
  const updated = args.updated.flatMap(row => {
    const previous = byId.get(row.id);
    if (!previous || row.title === undefined || row.title === previous.title) return [];
    return [{ id: row.id, title: row.title }];
  });
  const survivingOrder = args.order?.filter(id => byId.has(id));
  const scheduleChanged =
    args.updated.some(
      row => row.duration !== undefined && row.duration !== byId.get(row.id)?.duration
    ) ||
    (survivingOrder?.some((id, index) => id !== remaining[index]?.id) ?? false);
  return {
    event,
    added,
    updated,
    scheduleChanged,
    deleted: existing.filter(row => deletedIds.has(row.id)),
  };
}

const DEFAULT_EVENT_SPEAKER_ROLE_NAMES = new Set(['Organizer', 'Voter', 'Participant']);

async function loadAgendaItem(tx: AgendaTx, agendaItemId: string) {
  const item = await tx.run(zql.agenda_item.where('id', agendaItemId).one());
  if (!item) {
    throw new Error('Agenda item not found');
  }
  return item;
}

async function assertAssignableAgendaLead(tx: AgendaTx, ctx: AgendaCtx, userId: string) {
  if (tx.location === 'client') return;

  const user = await tx.run(applyUserQueryAccess(zql.user.where('id', userId), ctx.userID).one());
  if (!user) throw new Error('The selected agenda lead is unavailable');
}

async function assertAgendaItemAccess(
  tx: AgendaTx,
  ctx: AgendaCtx,
  agendaItem: { event_id?: string | null; amendment_id?: string | null },
  action: 'create' | 'update' | 'delete' | 'manage'
) {
  if (tx.location === 'client') return;

  if (agendaItem.event_id) {
    await can(tx, ctx, { action, resource: 'agendaItems', eventId: agendaItem.event_id });
    return;
  }

  if (agendaItem.amendment_id) {
    await can(tx, ctx, {
      action: 'update',
      resource: 'amendments',
      amendmentId: agendaItem.amendment_id,
    });
    return;
  }

  throw new PermissionError(action, 'agendaItems', 'parent required');
}

async function ensureDefaultEventSpeakerRights(tx: AgendaTx, eventId: string) {
  const roles = await tx.run(
    zql.role.where('event_id', eventId).where('scope', 'event').related('action_rights')
  );
  const now = Date.now();

  for (const role of roles) {
    if (!DEFAULT_EVENT_SPEAKER_ROLE_NAMES.has(role.name ?? '') || role.assignee_kind === 'guest') {
      continue;
    }

    const hasSpeakRight = (role.action_rights ?? []).some(
      right => right.resource === 'events' && right.action === 'speak'
    );

    if (hasSpeakRight) {
      continue;
    }

    await tx.mutate.action_right.insert({
      id: crypto.randomUUID(),
      resource: 'events',
      action: 'speak',
      role_id: role.id,
      group_id: null,
      event_id: eventId,
      amendment_id: null,
      blog_id: null,
      created_at: now,
    });
  }
}

async function assertAgendaItemAccessById(
  tx: AgendaTx,
  ctx: AgendaCtx,
  agendaItemId: string,
  action: 'update' | 'delete' | 'manage'
) {
  if (tx.location === 'client') return;
  const item = await loadAgendaItem(tx, agendaItemId);
  await assertAgendaItemAccess(tx, ctx, item, action);
}

async function loadAgendaItemForSpeaker(tx: AgendaTx, speakerId: string) {
  const speaker = await tx.run(zql.speaker_list.where('id', speakerId).one());
  if (!speaker) {
    throw new Error('Speaker list entry not found');
  }
  const agendaItem = await loadAgendaItem(tx, speaker.agenda_item_id);
  return { speaker, agendaItem };
}

async function assertCanManageSpeakersForAgendaItem(
  tx: AgendaTx,
  ctx: AgendaCtx,
  agendaItemId: string
) {
  const agendaItem = await loadAgendaItem(tx, agendaItemId);
  if (!agendaItem.event_id) {
    await assertAgendaItemAccess(tx, ctx, agendaItem, 'manage');
    return;
  }
  await can(tx, ctx, {
    action: 'manage_speakers',
    resource: 'events',
    eventId: agendaItem.event_id,
  });
}

async function hasEventPermission(
  tx: AgendaTx,
  ctx: AgendaCtx,
  eventId: string,
  action: ActionType
) {
  try {
    await can(tx, ctx, { action, resource: 'events', eventId });
    return true;
  } catch (error) {
    if (error instanceof PermissionError) {
      return false;
    }
    throw error;
  }
}

async function assertCanAddSpeaker(
  tx: AgendaTx,
  ctx: AgendaCtx,
  agendaItem: { event_id?: string | null },
  speakerUserId: string | null | undefined
) {
  requireAuthenticated(tx, ctx, { action: 'speak', resource: 'events' });

  if (!agendaItem.event_id) {
    throw new PermissionError('speak', 'events', 'event required');
  }
  const eventId = agendaItem.event_id;

  await ensureDefaultEventSpeakerRights(tx, eventId);

  if (speakerUserId === ctx.userID) {
    for (const action of ['speak', 'manage_speakers', 'active_voting', 'passive_voting'] as const) {
      if (await hasEventPermission(tx, ctx, eventId, action)) {
        return eventId;
      }
    }

    throw new PermissionError('speak', 'events', `event:${eventId}`);
  }

  await can(tx, ctx, {
    action: 'manage_speakers',
    resource: 'events',
    eventId,
  });
  return eventId;
}

async function assertSpeakerGenderQuota(
  tx: AgendaTx,
  agendaItem: { id: string; event_id: string },
  speakerUserId: string
) {
  const event = await tx.run(zql.event.where('id', agendaItem.event_id).one());
  if (!event?.gender_quota_enabled) return;

  const speakerUser = await tx.run(zql.user.where('id', speakerUserId).one());
  const speakers = await tx.run(
    zql.speaker_list.where('agenda_item_id', agendaItem.id).related('user')
  );

  const result = validateSpeakerGenderQuota({
    enabled: true,
    speakerGender: speakerUser?.gender ?? null,
    speakers,
  });

  if (!result.allowed) {
    throw new Error(getGenderQuotaErrorMessage(result));
  }
}

async function assertCanRemoveSpeaker(
  tx: AgendaTx,
  ctx: AgendaCtx,
  agendaItem: { event_id?: string | null },
  speakerUserId: string | null | undefined
) {
  requireAuthenticated(tx, ctx, { action: 'speak', resource: 'events' });

  if (!agendaItem.event_id) {
    throw new PermissionError('speak', 'events', 'event required');
  }

  if (speakerUserId === ctx.userID) {
    return;
  }

  await can(tx, ctx, {
    action: 'manage_speakers',
    resource: 'events',
    eventId: agendaItem.event_id,
  });
}

/** Shared mutators — run on both client and server. Server mutators may override these. */
export const agendaSharedMutators = {
  // Create an agenda item
  createAgendaItem: defineMutator(createAgendaItemSchema, async ({ tx, ctx, args }) => {
    const { userID } = ctx;
    await assertAgendaItemAccess(tx, ctx, args, 'create');
    if (args.lead_user_id) await assertAssignableAgendaLead(tx, ctx, args.lead_user_id);
    const now = Date.now();
    await tx.mutate.agenda_item.insert({
      ...args,
      creator_id: userID,
      created_at: now,
      updated_at: now,
    });
    if (args.event_id)
      await appendEntityActivity(tx, ctx, {
        table: 'event_activity',
        entityField: 'event_id',
        entityId: args.event_id,
        action: 'agenda_created',
        severity: 'high',
        context: { agenda_item_id: args.id, title: args.title ?? null, type: args.type ?? null },
      });
  }),

  createFull: defineMutator(createAgendaItemFullMutatorSchema, async ({ tx, ctx, args }) => {
    for (const agendaItem of args.agenda_items) {
      await agendaSharedMutators.createAgendaItem.fn({ tx, ctx, args: agendaItem });
    }
  }),

  appendBatch: defineMutator(appendAgendaBatchSchema, async ({ tx, ctx, args }) => {
    await insertAgendaBatch(tx, ctx, args.event_id, args.items);
  }),

  saveBatch: defineMutator(saveAgendaBatchSchema, async ({ tx, ctx, args }) => {
    await saveEventAgendaBatch(tx, ctx, args);
  }),

  linkAmendment: defineMutator(linkAgendaAmendmentSchema, async () => {
    // The server checks the current ballot state before updating both records.
  }),

  // Update an agenda item
  updateAgendaItem: defineMutator(updateAgendaItemSchema, async ({ tx, ctx, args }) => {
    await assertAgendaItemAccessById(tx, ctx, args.id, 'update');
    const existing = await tx.run(zql.agenda_item.where('id', args.id).one());
    if (args.lead_user_id && args.lead_user_id !== existing?.lead_user_id) {
      await assertAssignableAgendaLead(tx, ctx, args.lead_user_id);
    }
    const { id, ...fields } = args;
    await tx.mutate.agenda_item.update({
      id,
      ...fields,
      updated_at: Date.now(),
    });
    if (existing?.event_id) {
      const changes = buildActivityChanges(existing, fields, Object.keys(fields));
      if (changes.length > 0)
        await appendEntityActivity(tx, ctx, {
          table: 'event_activity',
          entityField: 'event_id',
          entityId: existing.event_id,
          action: 'agenda_updated',
          severity: changes.every(change => ['title', 'description'].includes(change.field))
            ? 'normal'
            : 'high',
          changes,
          context: { agenda_item_id: existing.id, title: existing.title ?? null },
        });
    }
  }),

  // Reorder agenda items
  reorderAgendaItems: defineMutator(reorderAgendaItemsSchema, async ({ tx, ctx, args }) => {
    const affectedEventIds = new Set<string>();
    for (const item of args.items) {
      await assertAgendaItemAccessById(tx, ctx, item.id, 'manage');
      const existing = await tx.run(zql.agenda_item.where('id', item.id).one());
      if (existing?.event_id) affectedEventIds.add(existing.event_id);
      await tx.mutate.agenda_item.update({
        id: item.id,
        order_index: item.order_index,
        updated_at: Date.now(),
      });
    }
    for (const eventId of affectedEventIds)
      await appendEntityActivity(tx, ctx, {
        table: 'event_activity',
        entityField: 'event_id',
        entityId: eventId,
        action: 'agenda_reordered',
        severity: 'high',
        context: { count: args.items.length },
      });
  }),

  saveOfflineTally: defineMutator(saveOfflineTallySchema, async ({ tx, ctx, args }) => {
    for (const [entryId, count] of Object.entries(args.counts)) {
      if (args.kind === 'election') {
        await electionSharedMutators.upsertOfflineTally.fn({
          tx,
          ctx,
          args: { election_id: args.ballot_id, phase: args.phase, candidate_id: entryId, count },
        });
      } else {
        await voteSharedMutators.upsertOfflineTally.fn({
          tx,
          ctx,
          args: { vote_id: args.ballot_id, phase: args.phase, choice_id: entryId, count },
        });
      }
    }
  }),

  // Add a speaker to the speaker list
  addSpeaker: defineMutator(createSpeakerListSchema, async ({ tx, ctx, args }) => {
    if (tx.location !== 'client') {
      const agendaItem = await loadAgendaItem(tx, args.agenda_item_id);
      const eventId = await assertCanAddSpeaker(tx, ctx, agendaItem, args.user_id);
      await assertSpeakerGenderQuota(tx, { id: agendaItem.id, event_id: eventId }, args.user_id);
    }

    const now = Date.now();
    await tx.mutate.speaker_list.insert({
      ...args,
      created_at: now,
    });
  }),

  // Delete an agenda item
  deleteAgendaItem: defineMutator(deleteAgendaItemSchema, async ({ tx, ctx, args }) => {
    await assertAgendaItemAccessById(tx, ctx, args.id, 'delete');
    const existing = await tx.run(zql.agenda_item.where('id', args.id).one());
    await tx.mutate.agenda_item.delete({ id: args.id });
    if (existing?.event_id)
      await appendEntityActivity(tx, ctx, {
        table: 'event_activity',
        entityField: 'event_id',
        entityId: existing.event_id,
        action: 'agenda_deleted',
        severity: 'high',
        context: {
          agenda_item_id: existing.id,
          title: existing.title ?? null,
          type: existing.type ?? null,
        },
      });
  }),

  // Remove a speaker from the speaker list
  removeSpeaker: defineMutator(deleteSpeakerListSchema, async ({ tx, ctx, args }) => {
    if (tx.location !== 'client') {
      const { speaker, agendaItem } = await loadAgendaItemForSpeaker(tx, args.id);
      await assertCanRemoveSpeaker(tx, ctx, agendaItem, speaker.user_id);
    }

    await tx.mutate.speaker_list.delete({ id: args.id });
  }),

  // Update a speaker in the speaker list
  updateSpeaker: defineMutator(
    z.object({
      id: z.string(),
      completed: z.boolean().optional(),
      order_index: z.number().optional(),
      time: z.number().optional(),
      start_time: z.number().nullable().optional(),
      end_time: z.number().nullable().optional(),
    }),
    async ({ tx, ctx, args }) => {
      if (tx.location !== 'client') {
        const { speaker } = await loadAgendaItemForSpeaker(tx, args.id);
        await assertCanManageSpeakersForAgendaItem(tx, ctx, speaker.agenda_item_id);
      }
      await tx.mutate.speaker_list.update(args);
    }
  ),

  // ── Agenda Item Change Requests ────────────────────────────────────

  // Create a junction record linking a CR (or final vote) to an agenda item
  createAgendaItemChangeRequest: defineMutator(
    createAgendaItemChangeRequestSchema,
    async ({ tx, ctx, args }) => {
      await assertAgendaItemAccessById(tx, ctx, args.agenda_item_id, 'manage');
      const now = Date.now();
      await tx.mutate.agenda_item_change_request.insert({
        ...args,
        created_at: now,
        updated_at: now,
      });
    }
  ),

  // Update a junction record (e.g. link vote_id, change status)
  updateAgendaItemChangeRequest: defineMutator(
    updateAgendaItemChangeRequestSchema,
    async ({ tx, ctx, args }) => {
      if (tx.location !== 'client') {
        const row = await tx.run(zql.agenda_item_change_request.where('id', args.id).one());
        if (!row) throw new Error('Agenda item change request not found');
        await assertAgendaItemAccessById(tx, ctx, row.agenda_item_id, 'manage');
      }

      const { id, ...fields } = args;
      await tx.mutate.agenda_item_change_request.update({
        id,
        ...fields,
        updated_at: Date.now(),
      });
    }
  ),

  // Reorder CR timeline items within an agenda item
  reorderAgendaItemChangeRequests: defineMutator(
    reorderAgendaItemChangeRequestsSchema,
    async ({ tx, ctx, args }) => {
      for (const item of args.items) {
        if (tx.location !== 'client') {
          const row = await tx.run(zql.agenda_item_change_request.where('id', item.id).one());
          if (!row) throw new Error('Agenda item change request not found');
          await assertAgendaItemAccessById(tx, ctx, row.agenda_item_id, 'manage');
        }
        await tx.mutate.agenda_item_change_request.update({
          id: item.id,
          order_index: item.order_index,
          updated_at: Date.now(),
        });
      }
    }
  ),

  // Delete a junction record
  deleteAgendaItemChangeRequest: defineMutator(
    deleteAgendaItemChangeRequestSchema,
    async ({ tx, ctx, args }) => {
      if (tx.location !== 'client') {
        const row = await tx.run(zql.agenda_item_change_request.where('id', args.id).one());
        if (!row) throw new Error('Agenda item change request not found');
        await assertAgendaItemAccessById(tx, ctx, row.agenda_item_id, 'manage');
      }

      await tx.mutate.agenda_item_change_request.delete({ id: args.id });
    }
  ),

  // Client-side no-op — server mutator handles the actual initialization
  initializeChangeRequestVoting: defineMutator(
    initializeChangeRequestVotingSchema,
    async ({ tx }) => {
      denyPublicApiMutation(tx, {
        action: 'manage_votes',
        resource: 'events',
        scope: 'server override required',
      });
      // Server-only: creates votes, choices, voters, and junction records
    }
  ),

  // Client-side no-op — server mutator materializes event-suggestion vote cards
  ensureEventSuggestionChangeRequestVotes: defineMutator(
    ensureEventSuggestionChangeRequestVotesSchema,
    async ({ tx }) => {
      denyPublicApiMutation(tx, {
        action: 'active_voting',
        resource: 'events',
        scope: 'server override required',
      });
      // Server-only: creates missing vote rows for confirmed event suggestions
    }
  ),

  // Client-side no-op — server mutator handles CR vote result processing
  processCRVoteResult: defineMutator(processCRVoteResultSchema, async ({ tx }) => {
    denyPublicApiMutation(tx, {
      action: 'manage_votes',
      resource: 'events',
      scope: 'server override required',
    });
    // Server-only: accepts/rejects suggestion, saves document version, advances timeline
  }),
};
