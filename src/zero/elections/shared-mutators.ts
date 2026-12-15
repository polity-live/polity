import { preserveDelegateElectionMetadata } from '@/features/elections/logic/electionAssignmentMetadata';
import { defineMutator } from '@rocicorp/zero';
import {
  deriveElectionMaxVotes,
  resolveElectionMode,
  resolveElectionSeatCount,
} from '@/features/elections/logic/electionMode';
import { zql } from '../schema';
import { can } from '../rbac/can';
import { requireOwner } from '../rbac/authorize';
import { PermissionError, isPermissionError } from '../rbac/errors';
import { defaultElectionBallotVisibility, isNamedBallot } from '../shared';
import {
  createElectionSchema,
  updateElectionSchema,
  deleteElectionSchema,
  createElectionCandidateSchema,
  updateElectionCandidateSchema,
  deleteElectionCandidateSchema,
  createElectorSchema,
  deleteElectorSchema,
  createIndicativeElectorParticipationSchema,
  createIndicativeCandidateSelectionSchema,
  replaceIndicativeElectionVoteSchema,
  createFinalElectorParticipationSchema,
  createFinalCandidateSelectionSchema,
  castFinalElectionVoteFullSchema,
  upsertElectionOfflineTallySchema,
  deleteElectionOfflineTallySchema,
  startElectionSchema,
  submitElectionVoteSchema,
} from './schema';

type ElectionTx = Parameters<typeof can>[0];
type ElectionCtx = Parameters<typeof can>[1];

async function loadElection(tx: ElectionTx, electionId: string) {
  const election = await tx.run(zql.election.where('id', electionId).one());
  if (!election) throw new Error('Election not found');
  return election;
}

async function loadElectionEventId(tx: ElectionTx, electionId: string) {
  const election = await loadElection(tx, electionId);
  if (!election.agenda_item_id) return { election, eventId: null as string | null };
  const agendaItem = await tx.run(zql.agenda_item.where('id', election.agenda_item_id).one());
  return { election, eventId: agendaItem?.event_id ?? null };
}

async function assertElectionManagerForEvent(
  tx: ElectionTx,
  ctx: ElectionCtx,
  eventId: string | null | undefined
) {
  if (!eventId) throw new PermissionError('manage_votes', 'events', 'event required');

  try {
    await can(tx, ctx, { action: 'manage', resource: 'elections', eventId });
  } catch (error) {
    if (!isPermissionError(error)) throw error;
    await can(tx, ctx, { action: 'manage_votes', resource: 'events', eventId });
  }
}

async function assertElectionManager(tx: ElectionTx, ctx: ElectionCtx, electionId: string) {
  if (tx.location === 'client') return;
  const { eventId } = await loadElectionEventId(tx, electionId);
  await assertElectionManagerForEvent(tx, ctx, eventId);
}

async function assertElectionManagerForAgendaItem(
  tx: ElectionTx,
  ctx: ElectionCtx,
  agendaItemId: string | null | undefined
) {
  if (tx.location === 'client') return;
  if (!agendaItemId) throw new PermissionError('manage', 'elections', 'agenda item required');
  const agendaItem = await tx.run(zql.agenda_item.where('id', agendaItemId).one());
  await assertElectionManagerForEvent(tx, ctx, agendaItem?.event_id);
}

async function assertElectionEventRight(
  tx: ElectionTx,
  ctx: ElectionCtx,
  electionId: string,
  action: 'active_voting' | 'passive_voting'
) {
  const { eventId } = await loadElectionEventId(tx, electionId);
  if (!eventId) throw new PermissionError(action, 'events', 'event required');
  await can(tx, ctx, { action, resource: 'events', eventId });
}

async function assertSelfElectionEventRightOrManager(
  tx: ElectionTx,
  ctx: ElectionCtx,
  args: {
    electionId: string;
    userId: string;
    action: 'active_voting' | 'passive_voting';
  }
) {
  if (tx.location === 'client') return;

  if (args.userId === ctx.userID) {
    try {
      await assertElectionEventRight(tx, ctx, args.electionId, args.action);
      return;
    } catch (error) {
      if (!isPermissionError(error)) throw error;
    }
  }

  await assertElectionManager(tx, ctx, args.electionId);
}

async function assertElectorOwner(
  tx: ElectionTx,
  ctx: ElectionCtx,
  electorId: string,
  electionId: string
) {
  if (tx.location === 'client') return;
  const elector = await tx.run(zql.elector.where('id', electorId).one());
  if (!elector || elector.election_id !== electionId) {
    throw new Error('Elector not found for this election.');
  }
  requireOwner(tx, ctx, elector.user_id, { action: 'active_voting', resource: 'events' });
  const { eventId, election } = await loadElectionEventId(tx, electionId);
  if (eventId && election.electorate_snapshotted_at == null) {
    throw new Error('The electorate has not been snapshotted.');
  }
}

async function ensureElectorRow(
  tx: ElectionTx,
  ctx: ElectionCtx,
  elector: { id: string; election_id: string; user_id: string }
) {
  await assertSelfElectionEventRightOrManager(tx, ctx, {
    electionId: elector.election_id,
    userId: elector.user_id,
    action: 'active_voting',
  });

  if (tx.location !== 'client') {
    const existingById = await tx.run(zql.elector.where('id', elector.id).one());
    if (existingById) {
      if (
        existingById.election_id !== elector.election_id ||
        existingById.user_id !== elector.user_id
      ) {
        throw new Error('Elector id is already used for a different election or user.');
      }
      return existingById.id;
    }

    const existingForUser = await tx.run(
      zql.elector.where('election_id', elector.election_id).where('user_id', elector.user_id).one()
    );
    if (existingForUser) return existingForUser.id;

    throw new Error('User is not part of the frozen electorate snapshot for this election.');
  }

  const now = Date.now();
  await tx.mutate.elector.insert({
    ...elector,
    created_at: now,
  });
  return elector.id;
}

async function assertElectorParticipationOwner(
  tx: ElectionTx,
  ctx: ElectionCtx,
  participationId: string,
  phase: 'indicative' | 'final'
) {
  if (tx.location === 'client') return;
  if (phase === 'indicative') {
    const participation = await tx.run(
      zql.indicative_elector_participation.where('id', participationId).one()
    );
    if (!participation) throw new Error('Election participation not found');
    if (participation.user_id !== ctx.userID) throw new Error('Elector does not own participation');
    return;
  }
  const participation = await tx.run(
    zql.final_elector_participation.where('id', participationId).one()
  );
  if (!participation) throw new Error('Election participation not found');
  if (!participation.elector_id) throw new Error('Elector is missing from final participation');
  await assertElectorOwner(tx, ctx, participation.elector_id, participation.election_id);
}

async function assertCandidateBelongsToElection(
  tx: ElectionTx,
  electionId: string,
  candidateId: string
) {
  if (tx.location === 'client') return;
  const candidate = await tx.run(zql.election_candidate.where('id', candidateId).one());
  if (!candidate || candidate.election_id !== electionId) {
    throw new Error('Election candidate not found for this election.');
  }
}

async function assertSecretElectionSelectionOwner(
  tx: ElectionTx,
  ctx: ElectionCtx,
  electionId: string,
  phase: 'indicative' | 'final'
) {
  const { eventId } = await loadElectionEventId(tx, electionId);
  if (!eventId) {
    throw new PermissionError('active_voting', 'events', 'event required');
  }

  const participation =
    phase === 'indicative'
      ? await tx.run(
          zql.indicative_elector_participation
            .where('election_id', electionId)
            .where('user_id', ctx.userID)
            .one()
        )
      : await (async () => {
          const elector = await tx.run(
            zql.elector.where('election_id', electionId).where('user_id', ctx.userID).one()
          );
          if (!elector) {
            throw new PermissionError('active_voting', 'events', `election:${electionId}`);
          }
          await assertElectorOwner(tx, ctx, elector.id, electionId);
          return tx.run(
            zql.final_elector_participation
              .where('election_id', electionId)
              .where('elector_id', elector.id)
              .one()
          );
        })();

  if (participation) {
    return;
  } else {
    throw new Error('Election participation not found');
  }
}

async function assertSecretElectionSelectionOwnerOrManager(
  tx: ElectionTx,
  ctx: ElectionCtx,
  electionId: string,
  phase: 'indicative' | 'final'
) {
  if (tx.location === 'client') return;

  try {
    await assertSecretElectionSelectionOwner(tx, ctx, electionId, phase);
  } catch {
    await assertElectionManager(tx, ctx, electionId);
  }
}

/** Shared mutators — run on both client and server. */
export const electionSharedMutators = {
  startElection: defineMutator(startElectionSchema, async () => {
    // Server-only electorate snapshot.
  }),
  submitElectionVote: defineMutator(submitElectionVoteSchema, async () => {
    // Server-only authenticated ballot submission.
  }),
  // Create an election
  createElection: defineMutator(createElectionSchema, async ({ tx, ctx, args }) => {
    await assertElectionManagerForAgendaItem(tx, ctx, args.agenda_item_id);
    const now = Date.now();
    const { position_id, debug_correlation_id, ...restArgs } = args;
    void debug_correlation_id;
    const electionMode = resolveElectionMode({
      electionMode: args.election_mode,
      seatCount: args.seat_count,
      maxVotes: args.max_votes,
    });
    const seatCount = resolveElectionSeatCount({
      electionMode,
      seatCount: args.seat_count,
      maxVotes: args.max_votes,
    });
    await tx.mutate.election.insert({
      ...restArgs,
      role_id: args.role_id ?? position_id ?? null,
      ballot_visibility: args.ballot_visibility ?? defaultElectionBallotVisibility,
      election_mode: electionMode,
      seat_count: seatCount,
      max_votes: deriveElectionMaxVotes(electionMode, seatCount),
      created_at: now,
      updated_at: now,
    });
  }),

  // Update an election
  updateElection: defineMutator(updateElectionSchema, async ({ tx, ctx, args }) => {
    await assertElectionManager(tx, ctx, args.id);
    const currentElection = await tx.run(zql.election.where('id', args.id).one());
    if (args.winner_candidate_id && tx.location === 'server') {
      const winner = await tx.run(
        zql.election_candidate
          .where('id', args.winner_candidate_id)
          .where('election_id', args.id)
          .one()
      );
      if (!winner) throw new Error('Winner must be a candidate in this election');
    }
    const { position_id, debug_correlation_id, ...restArgs } = args;
    void debug_correlation_id;
    const electionMode =
      args.election_mode !== undefined ||
      args.seat_count !== undefined ||
      args.max_votes !== undefined
        ? resolveElectionMode({
            electionMode: args.election_mode ?? currentElection?.election_mode,
            seatCount: args.seat_count ?? currentElection?.seat_count,
            maxVotes: args.max_votes ?? currentElection?.max_votes,
          })
        : undefined;
    const seatCount =
      electionMode !== undefined
        ? resolveElectionSeatCount({
            electionMode,
            seatCount: args.seat_count ?? currentElection?.seat_count,
            maxVotes: args.max_votes ?? currentElection?.max_votes,
          })
        : undefined;
    await tx.mutate.election.update({
      ...restArgs,
      ...(args.description !== undefined && currentElection
        ? {
            description: preserveDelegateElectionMetadata(
              currentElection.description,
              args.description
            ),
          }
        : {}),
      role_id: args.role_id ?? position_id ?? undefined,
      ...(electionMode !== undefined ? { election_mode: electionMode } : {}),
      ...(seatCount !== undefined ? { seat_count: seatCount } : {}),
      ...(electionMode !== undefined
        ? { max_votes: deriveElectionMaxVotes(electionMode, seatCount) }
        : {}),
      updated_at: Date.now(),
    });
  }),

  // Delete an election
  deleteElection: defineMutator(deleteElectionSchema, async ({ tx, ctx, args }) => {
    await assertElectionManager(tx, ctx, args.id);
    await tx.mutate.election.delete({ id: args.id });
  }),

  // Add a candidate to an election
  addCandidate: defineMutator(createElectionCandidateSchema, async ({ tx, ctx, args }) => {
    await assertSelfElectionEventRightOrManager(tx, ctx, {
      electionId: args.election_id,
      userId: args.user_id,
      action: 'passive_voting',
    });
    const now = Date.now();
    await tx.mutate.election_candidate.insert({
      ...args,
      created_at: now,
    });
  }),

  // Update a candidate
  updateCandidate: defineMutator(updateElectionCandidateSchema, async ({ tx, ctx, args }) => {
    if (tx.location !== 'client') {
      const candidate = await tx.run(zql.election_candidate.where('id', args.id).one());
      if (!candidate) throw new Error('Election candidate not found');
      const selfEditableFields = new Set(['name', 'description', 'image_url']);
      const changedFields = Object.keys(args).filter(field => field !== 'id');
      const isOwnContentUpdate =
        candidate.user_id === ctx.userID &&
        changedFields.length > 0 &&
        changedFields.every(field => selfEditableFields.has(field));

      if (isOwnContentUpdate) {
        await assertSelfElectionEventRightOrManager(tx, ctx, {
          electionId: candidate.election_id,
          userId: candidate.user_id,
          action: 'passive_voting',
        });
      } else {
        await assertElectionManager(tx, ctx, candidate.election_id);
      }
    }
    await tx.mutate.election_candidate.update(args);
  }),

  // Delete a candidate
  deleteCandidate: defineMutator(deleteElectionCandidateSchema, async ({ tx, ctx, args }) => {
    if (tx.location !== 'client') {
      const candidate = await tx.run(zql.election_candidate.where('id', args.id).one());
      if (!candidate) throw new Error('Election candidate not found');
      await assertSelfElectionEventRightOrManager(tx, ctx, {
        electionId: candidate.election_id,
        userId: candidate.user_id,
        action: 'passive_voting',
      });
    }
    await tx.mutate.election_candidate.delete({ id: args.id });
  }),

  // Add an elector
  createElector: defineMutator(createElectorSchema, async ({ tx }) => {
    if (tx.location !== 'client') {
      throw new Error('Elector rows are managed by the server-side electorate snapshot.');
    }
  }),

  // Remove an elector
  deleteElector: defineMutator(deleteElectorSchema, async ({ tx }) => {
    if (tx.location !== 'client') {
      throw new Error('Elector rows are managed by the server-side electorate snapshot.');
    }
  }),

  // Cast indicative election vote (creates participation + selection(s))
  castIndicativeElectionVote: defineMutator(
    createIndicativeElectorParticipationSchema,
    async ({ tx, ctx, args }) => {
      if (!args.elector_id)
        throw new Error('Elector is required for the legacy indicative mutator.');
      await assertElectorOwner(tx, ctx, args.elector_id, args.election_id);
      const now = Date.now();
      await tx.mutate.indicative_elector_participation.insert({
        ...args,
        user_id: ctx.userID,
        created_at: now,
      });
    }
  ),

  // Record an indicative candidate selection
  createIndicativeCandidateSelection: defineMutator(
    createIndicativeCandidateSelectionSchema,
    async ({ tx, ctx, args }) => {
      await assertCandidateBelongsToElection(tx, args.election_id, args.candidate_id);
      if (args.elector_participation_id) {
        await assertElectorParticipationOwner(tx, ctx, args.elector_participation_id, 'indicative');
      } else {
        await assertSecretElectionSelectionOwnerOrManager(tx, ctx, args.election_id, 'indicative');
      }
      const now = Date.now();
      await tx.mutate.indicative_candidate_selection.insert({
        ...args,
        created_at: now,
      });
    }
  ),

  replaceIndicativeElectionVote: defineMutator(
    replaceIndicativeElectionVoteSchema,
    async ({ tx, ctx, args }) => {
      const { elector, participation, selections } = args;
      if (!participation.elector_id && !elector) {
        throw new Error('Elector is required for the legacy indicative mutator.');
      }
      let electorId = participation.elector_id;
      if (elector) {
        if (
          elector.id !== participation.elector_id ||
          elector.election_id !== participation.election_id
        ) {
          throw new Error('Elector does not match indicative election participation.');
        }
        electorId = await ensureElectorRow(tx, ctx, elector);
      }
      if (!electorId) {
        throw new Error('Elector is required for the legacy indicative mutator.');
      }
      const resolvedParticipation = { ...participation, elector_id: electorId };
      await assertElectorOwner(
        tx,
        ctx,
        resolvedParticipation.elector_id,
        resolvedParticipation.election_id
      );

      const election = await loadElection(tx, resolvedParticipation.election_id);
      const isNamed = isNamedBallot(election.ballot_visibility ?? defaultElectionBallotVisibility);

      for (const selection of selections) {
        if (selection.election_id !== resolvedParticipation.election_id) {
          throw new Error('Indicative election selection does not belong to this election.');
        }
        await assertCandidateBelongsToElection(
          tx,
          resolvedParticipation.election_id,
          selection.candidate_id
        );
      }

      const existingParticipation = await tx.run(
        zql.indicative_elector_participation
          .where('election_id', resolvedParticipation.election_id)
          .where('elector_id', resolvedParticipation.elector_id)
          .one()
      );

      if (existingParticipation && !isNamed) {
        throw new Error(
          'You have already voted in this secret indicative election. Secret indicative votes cannot be changed.'
        );
      }

      if (isNamed && selections.some(selection => !selection.elector_participation_id)) {
        throw new Error('Named indicative elections require linked participation selections.');
      }

      const now = Date.now();
      const targetParticipation = existingParticipation ?? resolvedParticipation;

      if (!existingParticipation) {
        await tx.mutate.indicative_elector_participation.insert({
          ...resolvedParticipation,
          user_id: ctx.userID,
          created_at: now,
        });
      } else {
        const previousSelections = await tx.run(
          zql.indicative_candidate_selection.where(
            'elector_participation_id',
            existingParticipation.id
          )
        );

        for (const previousSelection of previousSelections) {
          await tx.mutate.indicative_candidate_selection.delete({ id: previousSelection.id });
        }
      }

      for (const selection of selections) {
        await tx.mutate.indicative_candidate_selection.insert({
          ...selection,
          elector_participation_id: isNamed ? targetParticipation.id : null,
          created_at: now,
        });
      }
    }
  ),

  // Cast final election vote (creates participation + selection(s))
  castFinalElectionVote: defineMutator(
    createFinalElectorParticipationSchema,
    async ({ tx, ctx, args }) => {
      await assertElectorOwner(tx, ctx, args.elector_id, args.election_id);
      const now = Date.now();
      await tx.mutate.final_elector_participation.insert({
        ...args,
        created_at: now,
      });
    }
  ),

  // Record a final candidate selection
  createFinalCandidateSelection: defineMutator(
    createFinalCandidateSelectionSchema,
    async ({ tx, ctx, args }) => {
      await assertCandidateBelongsToElection(tx, args.election_id, args.candidate_id);
      if (args.elector_participation_id) {
        await assertElectorParticipationOwner(tx, ctx, args.elector_participation_id, 'final');
      } else {
        await assertSecretElectionSelectionOwnerOrManager(tx, ctx, args.election_id, 'final');
      }
      const now = Date.now();
      await tx.mutate.final_candidate_selection.insert({
        ...args,
        created_at: now,
      });
    }
  ),

  castFinalElectionVoteFull: defineMutator(
    castFinalElectionVoteFullSchema,
    async ({ tx, ctx, args }) => {
      const { elector, participation, selections } = args;
      let resolvedParticipation = participation;
      if (elector) {
        if (
          elector.id !== participation.elector_id ||
          elector.election_id !== participation.election_id
        ) {
          throw new Error('Elector does not match final election participation.');
        }
        resolvedParticipation = {
          ...participation,
          elector_id: await ensureElectorRow(tx, ctx, elector),
        };
      }
      await assertElectorOwner(
        tx,
        ctx,
        resolvedParticipation.elector_id,
        resolvedParticipation.election_id
      );

      const election = await loadElection(tx, resolvedParticipation.election_id);
      const isNamed = isNamedBallot(election.ballot_visibility ?? defaultElectionBallotVisibility);

      for (const selection of selections) {
        if (selection.election_id !== resolvedParticipation.election_id) {
          throw new Error('Final election selection does not belong to this election.');
        }
        await assertCandidateBelongsToElection(
          tx,
          resolvedParticipation.election_id,
          selection.candidate_id
        );
      }

      const now = Date.now();
      await tx.mutate.final_elector_participation.insert({
        ...resolvedParticipation,
        created_at: now,
      });

      for (const selection of selections) {
        await tx.mutate.final_candidate_selection.insert({
          ...selection,
          elector_participation_id: isNamed ? resolvedParticipation.id : null,
          created_at: now,
        });
      }
    }
  ),

  upsertOfflineTally: defineMutator(upsertElectionOfflineTallySchema, async ({ tx, ctx, args }) => {
    await assertElectionManager(tx, ctx, args.election_id);
    const now = Date.now();
    const { debug_correlation_id, ...tallyArgs } = args;
    void debug_correlation_id;

    const existingTally =
      tallyArgs.id != null
        ? await tx.run(zql.election_offline_tally.where('id', tallyArgs.id).one())
        : await tx.run(
            zql.election_offline_tally
              .where('election_id', tallyArgs.election_id)
              .where('phase', tallyArgs.phase)
              .where('candidate_id', tallyArgs.candidate_id)
              .one()
          );

    if (!existingTally) {
      await tx.mutate.election_offline_tally.insert({
        id: tallyArgs.id ?? crypto.randomUUID(),
        election_id: tallyArgs.election_id,
        phase: tallyArgs.phase,
        candidate_id: tallyArgs.candidate_id,
        count: tallyArgs.count,
        updated_by_id: ctx.userID,
        created_at: now,
        updated_at: now,
      });
      return;
    } else {
      await tx.mutate.election_offline_tally.update({
        id: existingTally.id,
        count: tallyArgs.count,
        updated_by_id: ctx.userID,
        updated_at: now,
      });
    }
  }),

  deleteOfflineTally: defineMutator(deleteElectionOfflineTallySchema, async ({ tx, ctx, args }) => {
    if (tx.location !== 'client') {
      const tally = await tx.run(zql.election_offline_tally.where('id', args.id).one());
      if (!tally) throw new Error('Election offline tally not found');
      await assertElectionManager(tx, ctx, tally.election_id);
    }
    await tx.mutate.election_offline_tally.delete({ id: args.id });
  }),
};
