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
} from './schema';
import { appendEntityActivity, buildActivityChanges } from '../activity/shared';
import { z } from 'zod';
import { can } from '../rbac/can';
import { denyPublicApiMutation, requireAuthenticated } from '../rbac/authorize';
import { PermissionError } from '../rbac/errors';
import type { ActionType } from '../rbac/types';
import { zql } from '../schema';
import { electionSharedMutators } from '../elections/shared-mutators';
import { voteSharedMutators } from '../votes/shared-mutators';
import {
  getGenderQuotaErrorMessage,
  validateSpeakerGenderQuota,
} from '@/features/agendas/logic/speakerListGenderQuota';

type AgendaTx = Parameters<typeof can>[0];
type AgendaCtx = Parameters<typeof can>[1];

const DEFAULT_EVENT_SPEAKER_ROLE_NAMES = new Set(['Organizer', 'Voter', 'Participant']);

async function loadAgendaItem(tx: AgendaTx, agendaItemId: string) {
  const item = await tx.run(zql.agenda_item.where('id', agendaItemId).one());
  if (!item) {
    throw new Error('Agenda item not found');
  }
  return item;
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

  // Update an agenda item
  updateAgendaItem: defineMutator(updateAgendaItemSchema, async ({ tx, ctx, args }) => {
    await assertAgendaItemAccessById(tx, ctx, args.id, 'update');
    const existing = await tx.run(zql.agenda_item.where('id', args.id).one());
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
