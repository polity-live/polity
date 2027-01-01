import { defineMutator } from '@rocicorp/zero';
import { throwAppError } from '@/features/shared/errors';
import {
  parseDelegateElectionMetadata,
  type DelegateElectionAssignmentMeta,
} from '@/features/elections/logic/electionAssignmentMetadata';
import { collectExistingDelegateSeatRoleIds } from '@/features/elections/logic/delegateElectionScheduling';
import { logElectionFlowServer } from '@/features/elections/logic/electionFlowLogging';
import {
  resolveElectionMode,
  resolveElectionSeatCount,
} from '@/features/elections/logic/electionMode';
import { computeRoleScheduledRevoteDate } from '@/features/votes/utils/revote-scheduling';
import { mutators } from '../mutators';
import { zql } from '../schema';
import {
  assertCurrentOnlineBallotEligibility,
  snapshotElectionElectorate,
} from '../ballot-eligibility';
import { fireNotification } from '../server-notify';
import { applyElectionQueryAccess } from '../rbac/query-access';
import { readEventNotificationAudience } from '../events/notification-audience.server';
import {
  eventTitle,
  isOwnedAppTutorialAgendaItem,
  requireConfiguredRecentVotingPasswordVerification,
  recomputeEventCounters,
  requireRecentVotingPasswordVerification,
  syncUserWithEventConversation,
  userName,
} from '../server-helpers';
import { eventAllowsOnlineVoting, isUserForcedOfflineForEvent } from '../offline-roster-helpers';
import {
  createElectionSchema,
  updateElectionSchema,
  createElectionCandidateSchema,
  deleteElectionCandidateSchema,
  createIndicativeElectorParticipationSchema,
  replaceIndicativeElectionVoteSchema,
  createFinalElectorParticipationSchema,
  castFinalElectionVoteFullSchema,
  upsertElectionOfflineTallySchema,
  startElectionSchema,
  submitElectionVoteSchema,
} from './schema';

type ElectionServerTx = Parameters<typeof mutators.elections.createElection.fn>[0]['tx'];

interface CandidateLike {
  id: string;
  user_id?: string | null;
  name?: string | null;
  order_index?: number | null;
  status?: string | null;
}

interface SelectionLike {
  candidate_id?: string | null;
}

interface ElectionOfflineTallyLike {
  candidate_id?: string | null;
  phase?: string | null;
  count?: number | null;
}

interface WinnerResolutionResult {
  winners: CandidateLike[];
  voteCountByCandidateId: Map<string, number>;
  requiresRunoff: boolean;
  tiedCandidateIds: string[];
}

interface ElectionAssignmentResult {
  outcome: 'applied' | 'runoff_required' | 'no_winner' | 'skipped';
  winners: CandidateLike[];
  seatCount: number;
  tiedCandidateIds: string[];
}

function isFinalElectionVoteStatus(status?: string | null) {
  return status === 'final';
}

async function loadElectionEventId(tx: ElectionServerTx, electionId: string) {
  const election = await tx.run(zql.election.where('id', electionId).one());
  if (!election?.agenda_item_id) {
    return null;
  }

  const agendaItem = await tx.run(zql.agenda_item.where('id', election.agenda_item_id).one());
  return agendaItem?.event_id ?? null;
}

async function assertOnlineElectionVoteAllowed(
  tx: ElectionServerTx,
  args: {
    electionId: string;
    userId: string;
  }
) {
  const eventId = await loadElectionEventId(tx, args.electionId);
  if (!eventId) {
    return;
  }

  const [onlineVotingAllowed, forcedOffline] = await Promise.all([
    eventAllowsOnlineVoting(tx, eventId),
    isUserForcedOfflineForEvent(tx, eventId, args.userId),
  ]);
  if (!onlineVotingAllowed || forcedOffline) {
    throw new Error(
      'This election must be entered via the offline tally flow for this participant.'
    );
  }
}

export async function assertOfflineElectionTallyWithinCap(
  tx: ElectionServerTx,
  args: {
    electionId: string;
    phase: 'indicative' | 'final';
    counts: Readonly<Record<string, number>>;
  }
) {
  const [eventId, election] = await Promise.all([
    loadElectionEventId(tx, args.electionId),
    tx.run(zql.election.where('id', args.electionId).one()),
  ]);
  if (!eventId || !election) {
    throw new Error('Election is not linked to an event.');
  }

  const confirmedOfflineAttendeeCount = election.offline_electorate_size ?? 0;
  if (Object.values(args.counts).some(count => count > confirmedOfflineAttendeeCount)) {
    throwAppError('offline_tally_candidate_exceeds_limit', {
      count: confirmedOfflineAttendeeCount,
    });
  }

  const existingTallies = await tx.run(
    zql.election_offline_tally.where('election_id', args.electionId)
  );
  const counts = new Map(
    existingTallies
      .filter(tally => tally.phase === args.phase)
      .map(tally => [tally.candidate_id, tally.count])
  );
  for (const [candidateId, count] of Object.entries(args.counts)) counts.set(candidateId, count);
  const totalCount = Array.from(counts.values()).reduce((sum, count) => sum + count, 0);
  const maxOfflineVotes = confirmedOfflineAttendeeCount * Math.max(1, election.max_votes ?? 1);

  if (totalCount > maxOfflineVotes) {
    throwAppError('offline_tally_exceeds_limit', { count: maxOfflineVotes });
  }
}

function tallyCandidateVotes(
  candidates: readonly CandidateLike[],
  selections: readonly SelectionLike[],
  offlineTallies: readonly ElectionOfflineTallyLike[] = []
) {
  const voteCountByCandidateId = new Map<string, number>();

  for (const candidate of candidates) {
    voteCountByCandidateId.set(candidate.id, 0);
  }

  for (const selection of selections) {
    if (!selection.candidate_id) {
      continue;
    }

    voteCountByCandidateId.set(
      selection.candidate_id,
      (voteCountByCandidateId.get(selection.candidate_id) ?? 0) + 1
    );
  }

  for (const tally of offlineTallies) {
    if (tally.phase !== 'final' || !tally.candidate_id) {
      continue;
    }

    voteCountByCandidateId.set(
      tally.candidate_id,
      (voteCountByCandidateId.get(tally.candidate_id) ?? 0) + Math.max(0, tally.count ?? 0)
    );
  }

  return voteCountByCandidateId;
}

function countFinalOfflineTallies(offlineTallies: readonly ElectionOfflineTallyLike[] = []) {
  return offlineTallies.reduce(
    (sum, tally) => (tally.phase === 'final' ? sum + Math.max(0, tally.count ?? 0) : sum),
    0
  );
}

function getEligibleCandidates(candidates: readonly CandidateLike[]) {
  return candidates.filter(candidate => candidate.status !== 'declined');
}

function sortCandidatesByVotes(
  candidates: readonly CandidateLike[],
  selections: readonly SelectionLike[],
  offlineTallies: readonly ElectionOfflineTallyLike[] = []
) {
  const eligibleCandidates = getEligibleCandidates(candidates);
  const voteCountByCandidateId = tallyCandidateVotes(
    eligibleCandidates,
    selections,
    offlineTallies
  );
  const sortedCandidates = [...eligibleCandidates].sort((left, right) => {
    const voteDelta =
      (voteCountByCandidateId.get(right.id) ?? 0) - (voteCountByCandidateId.get(left.id) ?? 0);
    if (voteDelta !== 0) {
      return voteDelta;
    }

    const orderDelta =
      (left.order_index ?? Number.MAX_SAFE_INTEGER) -
      (right.order_index ?? Number.MAX_SAFE_INTEGER);
    if (orderDelta !== 0) {
      return orderDelta;
    }

    return left.id.localeCompare(right.id);
  });

  return {
    sortedCandidates,
    voteCountByCandidateId,
  };
}

function resolveSingleWinner(args: {
  candidates: readonly CandidateLike[];
  selections: readonly SelectionLike[];
  offlineTallies?: readonly ElectionOfflineTallyLike[];
  majorityType?: string | null;
}): WinnerResolutionResult {
  const { sortedCandidates, voteCountByCandidateId } = sortCandidatesByVotes(
    args.candidates,
    args.selections,
    args.offlineTallies
  );

  const winner = sortedCandidates[0];
  if (!winner) {
    return {
      winners: [],
      voteCountByCandidateId,
      requiresRunoff: false,
      tiedCandidateIds: [],
    };
  }

  const winnerVotes = voteCountByCandidateId.get(winner.id) ?? 0;
  if (winnerVotes <= 0) {
    return {
      winners: [],
      voteCountByCandidateId,
      requiresRunoff: false,
      tiedCandidateIds: [],
    };
  }

  const runnerUpVotes = sortedCandidates[1]
    ? (voteCountByCandidateId.get(sortedCandidates[1].id) as number)
    : -1;
  if (winnerVotes === runnerUpVotes) {
    return {
      winners: [],
      voteCountByCandidateId,
      requiresRunoff: true,
      tiedCandidateIds: sortedCandidates
        .filter(candidate => voteCountByCandidateId.get(candidate.id) === winnerVotes)
        .map(candidate => candidate.id),
    };
  }

  const totalVotes = args.selections.length + countFinalOfflineTallies(args.offlineTallies);
  if (args.majorityType === 'absolute' && winnerVotes <= totalVotes / 2) {
    return {
      winners: [],
      voteCountByCandidateId,
      requiresRunoff: false,
      tiedCandidateIds: [],
    };
  }

  if (args.majorityType === 'two_thirds' && winnerVotes < (totalVotes * 2) / 3) {
    return {
      winners: [],
      voteCountByCandidateId,
      requiresRunoff: false,
      tiedCandidateIds: [],
    };
  }

  return {
    winners: [winner],
    voteCountByCandidateId,
    requiresRunoff: false,
    tiedCandidateIds: [],
  };
}

function resolveMultiSeatWinners(args: {
  candidates: readonly CandidateLike[];
  selections: readonly SelectionLike[];
  offlineTallies?: readonly ElectionOfflineTallyLike[];
  seatCount: number;
}): WinnerResolutionResult {
  const seatCount = Math.max(0, args.seatCount);
  if (seatCount === 0) {
    return {
      winners: [],
      voteCountByCandidateId: new Map<string, number>(),
      requiresRunoff: false,
      tiedCandidateIds: [],
    };
  }

  const { sortedCandidates, voteCountByCandidateId } = sortCandidatesByVotes(
    args.candidates,
    args.selections,
    args.offlineTallies
  );

  const positiveVoteCandidates = sortedCandidates.filter(
    candidate => (voteCountByCandidateId.get(candidate.id) as number) > 0
  );
  const winners = positiveVoteCandidates.slice(0, seatCount);

  if (winners.length === 0) {
    return {
      winners: [],
      voteCountByCandidateId,
      requiresRunoff: false,
      tiedCandidateIds: [],
    };
  }

  // The empty-winners return above guarantees that this final slice entry exists.
  const boundaryWinner = winners[winners.length - 1] as CandidateLike;
  const nextCandidate = positiveVoteCandidates[winners.length];
  if (!nextCandidate) {
    return {
      winners,
      voteCountByCandidateId,
      requiresRunoff: false,
      tiedCandidateIds: [],
    };
  }

  const boundaryVotes = voteCountByCandidateId.get(boundaryWinner.id) as number;
  const nextVotes = voteCountByCandidateId.get(nextCandidate.id) as number;
  if (boundaryVotes === nextVotes) {
    return {
      winners: [],
      voteCountByCandidateId,
      requiresRunoff: true,
      tiedCandidateIds: positiveVoteCandidates
        .filter(candidate => voteCountByCandidateId.get(candidate.id) === boundaryVotes)
        .map(candidate => candidate.id),
    };
  }

  return {
    winners,
    voteCountByCandidateId,
    requiresRunoff: false,
    tiedCandidateIds: [],
  };
}

export const electionWinnerResolutionTestApi = {
  resolveMultiSeatWinners,
  resolveSingleWinner,
  tallyCandidateVotes,
};

async function addEventParticipantRoleLink(
  tx: ElectionServerTx,
  args: {
    eventParticipantId: string;
    roleId: string;
    assignedById?: string | null;
  }
) {
  const existingLink = await tx.run(
    zql.event_participant_role
      .where('event_participant_id', args.eventParticipantId)
      .where('role_id', args.roleId)
      .one()
  );

  if (existingLink) {
    return;
  }

  const now = Date.now();
  await tx.mutate.event_participant_role.insert({
    id: crypto.randomUUID(),
    event_participant_id: args.eventParticipantId,
    role_id: args.roleId,
    assigned_at: now,
    assigned_by_id: args.assignedById ?? null,
    created_at: now,
  });
}

async function resolveDefaultActiveParticipantRoleId(tx: ElectionServerTx, eventId: string) {
  const roles = await tx.run(
    zql.role.where('event_id', eventId).where('scope', 'event').orderBy('sort_order', 'asc')
  );

  return (
    roles.find(role => role.default_invite_role && role.assignee_kind !== 'guest')?.id ??
    roles.find(role => role.name === 'Voter' && role.assignee_kind !== 'guest')?.id ??
    roles.find(role => role.name === 'Participant' && role.assignee_kind !== 'guest')?.id ??
    roles.find(role => role.assignee_kind !== 'guest')?.id ??
    null
  );
}

async function ensureActiveEventParticipant(
  tx: ElectionServerTx,
  args: {
    eventId: string;
    userId: string;
    assignedById?: string | null;
  }
) {
  const existingParticipant = await tx.run(
    zql.event_participant.where('event_id', args.eventId).where('user_id', args.userId).one()
  );
  const event = await tx.run(zql.event.where('id', args.eventId).one());
  const now = Date.now();

  let participantId = existingParticipant?.id ?? null;

  if (!existingParticipant) {
    participantId = crypto.randomUUID();
    await tx.mutate.event_participant.insert({
      id: participantId,
      event_id: args.eventId,
      user_id: args.userId,
      group_id: event?.group_id ?? null,
      status: 'active',
      visibility: event?.visibility ?? 'public',
      instance_date: null,
      created_at: now,
    });
  } else if (existingParticipant.status !== 'active') {
    await tx.mutate.event_participant.update({
      id: existingParticipant.id,
      status: 'active',
      group_id: event?.group_id ?? existingParticipant.group_id ?? null,
    });
  }

  if (!participantId) {
    return null;
  }

  const defaultRoleId = await resolveDefaultActiveParticipantRoleId(tx, args.eventId);
  if (defaultRoleId) {
    await addEventParticipantRoleLink(tx, {
      eventParticipantId: participantId,
      roleId: defaultRoleId,
      assignedById: args.assignedById,
    });
  }

  await syncUserWithEventConversation(tx, {
    eventId: args.eventId,
    userId: args.userId,
  });

  return participantId;
}

async function syncRoleHoldersForRole(
  tx: ElectionServerTx,
  args: {
    roleId: string;
    userIds: string[];
    updateRoleTerm?: boolean;
  }
) {
  const role = await tx.run(zql.role.where('id', args.roleId).one());
  if (!role) {
    return;
  }

  const desiredUserIds = [...new Set(args.userIds.filter(Boolean))];
  const desiredUserIdSet = new Set(desiredUserIds);
  const now = Date.now();
  const currentEntries = await tx.run(zql.role_holder_history.where('role_id', args.roleId));
  const activeEntries = currentEntries.filter(entry => !entry.end_date);
  const activeUserIdSet = new Set(activeEntries.map(entry => entry.user_id));

  for (const entry of activeEntries) {
    if (desiredUserIdSet.has(entry.user_id)) {
      continue;
    }

    await tx.mutate.role_holder_history.update({
      id: entry.id,
      end_date: now,
      reason: 'term_ended',
    });
  }

  for (const userId of desiredUserIds) {
    if (activeUserIdSet.has(userId)) {
      continue;
    }

    await tx.mutate.role_holder_history.insert({
      id: crypto.randomUUID(),
      role_id: args.roleId,
      user_id: userId,
      start_date: now,
      end_date: null,
      reason: 'elected',
      created_at: now,
    });
  }

  if (args.updateRoleTerm && desiredUserIds.length > 0) {
    await tx.mutate.role.update({
      id: role.id,
      term_start_date: now,
      scheduled_revote_date: computeRoleScheduledRevoteDate({
        termStartDate: now,
        recurrencePattern: role.recurrence_pattern,
        recurrenceInterval: role.recurrence_interval,
      }),
    });
  }
}

async function assignHolderToRole(
  tx: ElectionServerTx,
  args: {
    roleId: string;
    userId: string;
    updateRoleTerm?: boolean;
  }
) {
  await syncRoleHoldersForRole(tx, {
    roleId: args.roleId,
    userIds: [args.userId],
    updateRoleTerm: args.updateRoleTerm,
  });
}

async function syncUsersToEventRole(
  tx: ElectionServerTx,
  args: {
    roleId: string;
    eventId: string;
    userIds: string[];
    assignedById?: string | null;
  }
) {
  const desiredUserIds = [...new Set(args.userIds.filter(Boolean))];
  const desiredUserIdSet = new Set(desiredUserIds);
  const participants = await tx.run(
    zql.event_participant.where('event_id', args.eventId).related('participant_roles')
  );

  for (const participant of participants) {
    for (const link of participant.participant_roles || []) {
      if (link.role_id !== args.roleId || desiredUserIdSet.has(participant.user_id)) {
        continue;
      }

      await tx.mutate.event_participant_role.delete({ id: link.id });
    }
  }

  for (const userId of desiredUserIds) {
    const participantId = await ensureActiveEventParticipant(tx, {
      eventId: args.eventId,
      userId,
      assignedById: args.assignedById,
    });

    if (!participantId) {
      continue;
    }

    await addEventParticipantRoleLink(tx, {
      eventParticipantId: participantId,
      roleId: args.roleId,
      assignedById: args.assignedById,
    });
  }

  await recomputeEventCounters(tx, args.eventId);
}

async function syncConfirmedDelegatesFromSeatRoles(
  tx: ElectionServerTx,
  args: {
    meta: DelegateElectionAssignmentMeta;
    assignedById?: string | null;
    correlationId?: string | null;
  }
) {
  if (args.meta.allSeatRoleIds.length === 0) {
    return;
  }

  // Elections can close in a different order than they were created.
  const sourceGroupRoles = await tx.run(
    zql.role
      .where('group_id', args.meta.sourceGroupId)
      .where('scope', 'group')
      .whereExists('elections')
      .related('elections')
  );
  const linkedSeatRoleIds = collectExistingDelegateSeatRoleIds(
    sourceGroupRoles,
    args.meta.sourceGroupId,
    args.meta.targetEventId
  );
  const allSeatRoleIds = [...new Set([...args.meta.allSeatRoleIds, ...linkedSeatRoleIds])];
  const holderHistory = await tx.run(
    zql.role_holder_history.where('role_id', 'IN', allSeatRoleIds)
  );
  const activeHolderByRoleId = new Map<string, (typeof holderHistory)[number]>();

  for (const entry of holderHistory) {
    if (entry.end_date) {
      continue;
    }

    activeHolderByRoleId.set(entry.role_id, entry);
  }

  const desiredSeatCountByUserId = new Map<string, number>();
  for (const roleId of allSeatRoleIds) {
    const activeHolder = activeHolderByRoleId.get(roleId);
    if (!activeHolder) {
      continue;
    }

    desiredSeatCountByUserId.set(
      activeHolder.user_id,
      (desiredSeatCountByUserId.get(activeHolder.user_id) ?? 0) + 1
    );
  }

  const existingDelegates = await tx.run(
    zql.event_delegate
      .where('event_id', args.meta.targetEventId)
      .where('group_id', args.meta.sourceGroupId)
  );
  const existingDelegateByUserId = new Map(
    existingDelegates.map(delegate => [delegate.user_id, delegate])
  );
  const now = Date.now();
  const upsertedDelegates: { userId: string; seatCount: number }[] = [];
  const removedDelegateUserIds: string[] = [];

  for (const [userId, seatCount] of desiredSeatCountByUserId.entries()) {
    const existingDelegate = existingDelegateByUserId.get(userId);
    if (existingDelegate) {
      await tx.mutate.event_delegate.update({
        id: existingDelegate.id,
        status: 'confirmed',
        seat_count: seatCount,
      });
      existingDelegateByUserId.delete(userId);
    } else {
      await tx.mutate.event_delegate.insert({
        id: crypto.randomUUID(),
        event_id: args.meta.targetEventId,
        user_id: userId,
        group_id: args.meta.sourceGroupId,
        status: 'confirmed',
        seat_count: seatCount,
        created_at: now,
      });
    }

    upsertedDelegates.push({ userId, seatCount });

    await ensureActiveEventParticipant(tx, {
      eventId: args.meta.targetEventId,
      userId,
      assignedById: args.assignedById,
    });
  }

  for (const staleDelegate of existingDelegateByUserId.values()) {
    await tx.mutate.event_delegate.delete({ id: staleDelegate.id });
    removedDelegateUserIds.push(staleDelegate.user_id);
  }

  await recomputeEventCounters(tx, args.meta.targetEventId);

  logElectionFlowServer('election-close-final-vote', 'delegate-sync-finished', {
    correlationId: args.correlationId ?? null,
    targetEventId: args.meta.targetEventId,
    sourceGroupId: args.meta.sourceGroupId,
    upsertedDelegates,
    removedDelegateUserIds,
  });
}

export function resolveFinalElectionResults(election: {
  description?: unknown;
  election_mode?: string | null;
  seat_count?: number | null;
  max_votes?: number | null;
  majority_type?: string | null;
  candidates: readonly CandidateLike[];
  final_selections: readonly SelectionLike[];
  offline_tallies: readonly ElectionOfflineTallyLike[];
}) {
  const metadata = parseDelegateElectionMetadata(election.description);
  const mode = resolveElectionMode({
    electionMode: election.election_mode,
    seatCount: election.seat_count,
    maxVotes: election.max_votes,
    delegateAssignmentMode: metadata?.mode ?? null,
  });
  const seatCount = metadata
    ? Math.max(1, metadata.seatRoleIds.length)
    : resolveElectionSeatCount({
        electionMode: mode,
        seatCount: election.seat_count,
        maxVotes: election.max_votes,
        fallbackSeatCount: 1,
      });
  const ballots = {
    candidates: election.candidates,
    selections: election.final_selections,
    offlineTallies: election.offline_tallies,
  };
  const resolution =
    metadata?.mode === 'list' || mode === 'list' || seatCount > 1
      ? resolveMultiSeatWinners({ ...ballots, seatCount })
      : resolveSingleWinner({ ...ballots, majorityType: election.majority_type });

  return { metadata, mode, seatCount, resolution };
}

async function applyElectionAssignments(
  tx: ElectionServerTx,
  args: {
    electionId: string;
    assignedById?: string | null;
    correlationId?: string | null;
  }
): Promise<ElectionAssignmentResult> {
  const election = await tx.run(
    zql.election
      .where('id', args.electionId)
      .related('role')
      .related('candidates')
      .related('final_selections')
      .related('offline_tallies')
      .one()
  );

  if (!election) {
    return {
      outcome: 'skipped',
      winners: [],
      seatCount: 0,
      tiedCandidateIds: [],
    };
  }

  const {
    metadata,
    mode: resolvedMode,
    seatCount: resolvedSeatCount,
    resolution: winnerResolution,
  } = resolveFinalElectionResults({
    ...election,
    candidates: election.candidates || [],
    final_selections: election.final_selections || [],
    offline_tallies: election.offline_tallies || [],
  });

  logElectionFlowServer('election-close-final-vote', 'winner-resolution-computed', {
    correlationId: args.correlationId ?? null,
    electionId: election.id,
    roleId: election.role?.id,
    mode: resolvedMode,
    seatCount: resolvedSeatCount,
    winnerIds: winnerResolution.winners.map(winner => winner.id),
    tiedCandidateIds: winnerResolution.tiedCandidateIds,
    requiresRunoff: winnerResolution.requiresRunoff,
  });

  if (winnerResolution.requiresRunoff) {
    await tx.mutate.election.update({
      id: election.id,
      status: 'runoff_required',
      updated_at: Date.now(),
    });

    logElectionFlowServer('election-close-final-vote', 'runoff-required', {
      correlationId: args.correlationId ?? null,
      electionId: election.id,
      tiedCandidateIds: winnerResolution.tiedCandidateIds,
      seatCount: resolvedSeatCount,
    });

    return {
      outcome: 'runoff_required',
      winners: [],
      seatCount: resolvedSeatCount,
      tiedCandidateIds: winnerResolution.tiedCandidateIds,
    };
  }

  if (!election.role?.id) {
    return {
      outcome: winnerResolution.winners.length ? 'applied' : 'no_winner',
      winners: winnerResolution.winners,
      seatCount: resolvedSeatCount,
      tiedCandidateIds: [],
    };
  }

  if (metadata) {
    for (const [index, roleId] of metadata.seatRoleIds.entries()) {
      const winner = winnerResolution.winners[index];
      if (!winner?.user_id) {
        continue;
      }

      await assignHolderToRole(tx, {
        roleId,
        userId: winner.user_id,
        updateRoleTerm: false,
      });
    }

    logElectionFlowServer('election-close-final-vote', 'delegate-seat-roles-synced', {
      correlationId: args.correlationId ?? null,
      electionId: election.id,
      seatRoleIds: metadata.seatRoleIds,
      assignedWinnerIds: winnerResolution.winners
        .map(winner => winner.user_id)
        .filter((userId): userId is string => Boolean(userId)),
    });

    await syncConfirmedDelegatesFromSeatRoles(tx, {
      meta: metadata,
      assignedById: args.assignedById,
      correlationId: args.correlationId,
    });

    return {
      outcome: winnerResolution.winners.length > 0 ? 'applied' : 'no_winner',
      winners: winnerResolution.winners,
      seatCount: resolvedSeatCount,
      tiedCandidateIds: [],
    };
  }

  const winnerUserIds = [
    ...new Set(
      winnerResolution.winners
        .map(winner => winner.user_id)
        .filter((userId): userId is string => Boolean(userId))
    ),
  ];

  if (winnerUserIds.length === 0) {
    return {
      outcome: 'no_winner',
      winners: [],
      seatCount: resolvedSeatCount,
      tiedCandidateIds: [],
    };
  }

  await syncRoleHoldersForRole(tx, {
    roleId: election.role.id,
    userIds: winnerUserIds,
    updateRoleTerm: election.role.scope === 'group',
  });

  logElectionFlowServer('election-close-final-vote', 'role-holders-synced', {
    correlationId: args.correlationId ?? null,
    electionId: election.id,
    roleId: election.role.id,
    scope: election.role.scope ?? null,
    winnerUserIds,
  });

  if (election.role.scope === 'event' && election.role.event_id) {
    await syncUsersToEventRole(tx, {
      roleId: election.role.id,
      eventId: election.role.event_id,
      userIds: winnerUserIds,
      assignedById: args.assignedById,
    });

    logElectionFlowServer('election-close-final-vote', 'event-participants-synced', {
      correlationId: args.correlationId ?? null,
      electionId: election.id,
      eventId: election.role.event_id,
      roleId: election.role.id,
      winnerUserIds,
    });
  }

  return {
    outcome: 'applied',
    winners: winnerResolution.winners,
    seatCount: resolvedSeatCount,
    tiedCandidateIds: [],
  };
}

export const electionServerMutatorTestApi = {
  addEventParticipantRoleLink,
  applyElectionAssignments,
  assertOfflineElectionTallyWithinCap,
  assertOnlineElectionVoteAllowed,
  ensureActiveEventParticipant,
  isFinalElectionVoteStatus,
  resolveDefaultActiveParticipantRoleId,
  syncConfirmedDelegatesFromSeatRoles,
  syncRoleHoldersForRole,
  syncUsersToEventRole,
};

/** Server-only mutators — override shared mutators with additional server-side logic. */
export const electionServerMutators = {
  startElection: defineMutator(startElectionSchema, async ({ tx, ctx, args }) => {
    const election = await tx.run(zql.election.where('id', args.election_id).one());
    if (!election) throw new Error('Election not found.');
    await electionServerMutators.updateElection.fn({
      tx,
      ctx,
      args: {
        id: args.election_id,
        status: args.phase,
        ...(args.closing_end_time !== undefined ? { closing_end_time: args.closing_end_time } : {}),
      },
    });
  }),

  submitElectionVote: defineMutator(submitElectionVoteSchema, async ({ tx, ctx, args }) => {
    const election = await tx.run(zql.election.where('id', args.election_id).one());
    if (!(await isOwnedAppTutorialAgendaItem(tx, election?.agenda_item_id, ctx.userID))) {
      await requireRecentVotingPasswordVerification(tx, ctx.userID);
    }
    const currentPhase = election?.status === 'indication' ? 'indicative' : election?.status;
    if (!election || currentPhase !== args.phase) {
      throw new Error(`The ${args.phase} election is not open.`);
    }
    if (args.candidate_ids.length > election.max_votes) {
      throw new Error(`This election allows at most ${election.max_votes} selections.`);
    }
    const candidates = await tx.run(zql.election_candidate.where('election_id', args.election_id));
    const validCandidateIds = new Set(candidates.map(candidate => candidate.id));
    if (args.candidate_ids.some(candidateId => !validCandidateIds.has(candidateId))) {
      throw new Error('Candidate not found for this election.');
    }

    if (args.phase === 'indicative') {
      await assertCurrentOnlineBallotEligibility(tx, election.agenda_item_id, ctx.userID);
      const existing = await tx.run(
        zql.indicative_elector_participation
          .where('election_id', args.election_id)
          .where('user_id', ctx.userID)
          .one()
      );
      if (existing?.id === args.idempotency_id) return;
      if (existing && (election.ballot_visibility ?? 'secret') !== 'named') {
        throw new Error('You have already cast a secret indicative election vote.');
      }
      const participationId = existing?.id ?? args.idempotency_id;
      if (existing) {
        const previousSelections = await tx.run(
          zql.indicative_candidate_selection.where('elector_participation_id', existing.id)
        );
        for (const selection of previousSelections) {
          await tx.mutate.indicative_candidate_selection.delete({ id: selection.id });
        }
      } else {
        await tx.mutate.indicative_elector_participation.insert({
          id: participationId,
          election_id: args.election_id,
          user_id: ctx.userID,
          elector_id: null,
          created_at: Date.now(),
        });
      }
      for (const candidateId of args.candidate_ids) {
        await tx.mutate.indicative_candidate_selection.insert({
          id: crypto.randomUUID(),
          election_id: args.election_id,
          candidate_id: candidateId,
          elector_participation_id:
            (election.ballot_visibility ?? 'secret') === 'named' ? participationId : null,
          created_at: Date.now(),
        });
      }
      return;
    }

    if (election.electorate_snapshotted_at == null) {
      throw new Error('The electorate has not been snapshotted.');
    }
    const elector = await tx.run(
      zql.elector.where('election_id', args.election_id).where('user_id', ctx.userID).one()
    );
    if (!elector) {
      throw new Error('You are not part of the electorate snapshot for this election.');
    }
    if (elector.participation_channel !== 'online') {
      throw new Error('This vote must be entered via the offline tally flow for this participant.');
    }

    const existing = await tx.run(
      zql.final_elector_participation
        .where('election_id', args.election_id)
        .where('elector_id', elector.id)
        .one()
    );
    if (existing?.id === args.idempotency_id) return;
    if (existing) throw new Error('You have already cast a final election vote.');
    await mutators.elections.castFinalElectionVoteFull.fn({
      tx,
      ctx,
      args: {
        participation: {
          id: args.idempotency_id,
          election_id: args.election_id,
          elector_id: elector.id,
        },
        selections: args.candidate_ids.map(candidateId => ({
          id: crypto.randomUUID(),
          election_id: args.election_id,
          candidate_id: candidateId,
          elector_participation_id:
            (election.ballot_visibility ?? 'secret') === 'named' ? args.idempotency_id : null,
        })),
      },
    });
  }),

  createElection: defineMutator(createElectionSchema, async ({ tx, ctx, args }) => {
    await mutators.elections.createElection.fn({ tx, ctx, args });

    const delegateAssignmentMeta = parseDelegateElectionMetadata(args.description);
    logElectionFlowServer(
      delegateAssignmentMeta ? 'delegate-assignment-create' : 'agenda-election-create',
      'create-election-confirmed',
      {
        correlationId: args.debug_correlation_id ?? null,
        electionId: args.id,
        agendaItemId: args.agenda_item_id ?? null,
        roleId: args.role_id ?? null,
        mode: args.election_mode ?? null,
        seatCount: args.seat_count ?? null,
        delegateAssignment: Boolean(delegateAssignmentMeta),
        targetEventId: delegateAssignmentMeta?.targetEventId ?? null,
      }
    );

    if (args.agenda_item_id) {
      const agendaItem = await tx.run(zql.agenda_item.where('id', args.agenda_item_id).one());
      if (agendaItem?.event_id) {
        await recomputeEventCounters(tx, agendaItem.event_id);
      }
    }
  }),

  addCandidate: defineMutator(createElectionCandidateSchema, async ({ tx, ctx, args }) => {
    if (args.user_id === ctx.userID) {
      await requireConfiguredRecentVotingPasswordVerification(tx, ctx.userID);
    }

    await mutators.elections.addCandidate.fn({ tx, ctx, args });

    const election = await tx.run(zql.election.where('id', args.election_id).related('role').one());
    if (!election) return;
    const agendaItem = election.agenda_item_id
      ? await tx.run(zql.agenda_item.where('id', election.agenda_item_id).one())
      : undefined;
    const candidateQuery = applyElectionQueryAccess(
      zql.election.where('id', election.id),
      args.user_id
    ).one();
    if (!agendaItem?.event_id) {
      if (
        election.role?.group_id &&
        args.user_id !== ctx.userID &&
        (await tx.run(candidateQuery))
      ) {
        fireNotification('notifyGroupCandidateNominated', {
          senderId: ctx.userID,
          groupId: election.role.group_id,
          recipientUserId: args.user_id,
          electionTitle: election.title ?? 'Election',
        });
      }
      return;
    }

    const [eTitle, fallbackCandidateName] = await Promise.all([
      eventTitle(tx, agendaItem.event_id),
      userName(tx, args.user_id),
    ]);

    const privateBallot =
      election.visibility !== 'public' && election.visibility !== 'authenticated';
    const notification = {
      senderId: ctx.userID,
      eventId: agendaItem.event_id,
      eventTitle: eTitle,
      candidateName: args.name ?? fallbackCandidateName,
      agendaItemId: agendaItem.id,
      privateBallot,
      recipientUserIds: privateBallot
        ? undefined
        : await readEventNotificationAudience(tx, agendaItem.event_id, ctx.userID),
    };
    if (args.user_id !== ctx.userID && (await tx.run(candidateQuery))) {
      fireNotification('notifyCandidateAdded', { ...notification, recipientUserId: args.user_id });
      fireNotification('notifyCandidateAdded', { ...notification, excludeUserId: args.user_id });
    } else {
      fireNotification('notifyCandidateAdded', notification);
    }
  }),

  deleteCandidate: defineMutator(deleteElectionCandidateSchema, async ({ tx, ctx, args }) => {
    const candidate = await tx.run(zql.election_candidate.where('id', args.id).one());
    if (candidate?.user_id === ctx.userID) {
      await requireConfiguredRecentVotingPasswordVerification(tx, ctx.userID);
    }

    await mutators.elections.deleteCandidate.fn({ tx, ctx, args });
  }),

  updateElection: defineMutator(updateElectionSchema, async ({ tx, ctx, args }) => {
    const oldElection = await tx.run(zql.election.where('id', args.id).related('role').one());
    const isStartingFinalVote =
      oldElection &&
      !isFinalElectionVoteStatus(oldElection.status) &&
      isFinalElectionVoteStatus(args.status);
    const isClosingFinalVote =
      oldElection && isFinalElectionVoteStatus(oldElection.status) && args.status === 'closed';

    if (isStartingFinalVote && oldElection) {
      await snapshotElectionElectorate(tx, oldElection.id);
    }

    await mutators.elections.updateElection.fn({ tx, ctx, args });

    if (oldElection?.agenda_item_id) {
      const agendaItem = await tx.run(
        zql.agenda_item.where('id', oldElection.agenda_item_id).one()
      );
      if (agendaItem?.event_id) {
        await recomputeEventCounters(tx, agendaItem.event_id);

        if (isStartingFinalVote) {
          const eTitle = await eventTitle(tx, agendaItem.event_id);
          const electionTitle = args.title ?? oldElection.title ?? 'Election';

          fireNotification('notifyElectionStarted', {
            senderId: ctx.userID,
            eventId: agendaItem.event_id,
            eventTitle: eTitle,
            electionTitle,
          });
        }
      }
    }

    if (isClosingFinalVote && (oldElection.agenda_item_id || oldElection.role_id)) {
      const assignmentResult = await applyElectionAssignments(tx, {
        electionId: args.id,
        assignedById: ctx.userID,
        correlationId: args.debug_correlation_id ?? null,
      });

      const ai = oldElection.agenda_item_id
        ? await tx.run(zql.agenda_item.where('id', oldElection.agenda_item_id).one())
        : undefined;
      if (assignmentResult.outcome !== 'skipped' && (ai?.event_id || oldElection.role?.group_id)) {
        const winnerNames = await Promise.all(
          assignmentResult.winners.map(
            async winner =>
              winner.name || (winner.user_id && (await userName(tx, winner.user_id))) || 'Candidate'
          )
        );
        const visibility = args.visibility ?? oldElection.visibility;
        const privateBallot = visibility !== 'public' && visibility !== 'authenticated';
        const notification = {
          senderId: ctx.userID,
          electionTitle: args.title ?? oldElection.title ?? 'Election',
          outcome: assignmentResult.outcome,
          winnerNames,
          privateBallot,
        };
        if (ai?.event_id) {
          const audience = await readEventNotificationAudience(tx, ai.event_id, ctx.userID);
          const eventNotice = { ...notification, eventId: ai.event_id, agendaItemId: ai.id };
          fireNotification('notifyElectionResult', {
            ...eventNotice,
            recipientUserIds: privateBallot ? undefined : audience,
          });
          if (privateBallot) {
            for (const recipientUserId of audience) {
              const readable = await tx.run(
                applyElectionQueryAccess(zql.election.where('id', args.id), recipientUserId).one()
              );
              if (readable)
                fireNotification('notifyElectionResult', { ...eventNotice, recipientUserId });
            }
          }
        } else if (oldElection.role?.group_id) {
          const groupId = oldElection.role.group_id;
          const group = await tx.run(
            zql.group
              .where('id', groupId)
              .related('memberships', memberships =>
                memberships.where('status', 'IN', ['active', 'member', 'admin'])
              )
              .one()
          );
          if (group) {
            const groupNotice = { ...notification, groupId };
            fireNotification('notifyGroupElectionResult', groupNotice);
            const recipients = new Set([
              group.owner_id,
              ...group.memberships.map(member => member.user_id),
            ]);
            recipients.delete(ctx.userID);
            for (const recipientUserId of recipients) {
              if (!recipientUserId) continue;
              if (
                await tx.run(
                  applyElectionQueryAccess(zql.election.where('id', args.id), recipientUserId).one()
                )
              ) {
                fireNotification('notifyGroupElectionResult', { ...groupNotice, recipientUserId });
              }
            }
          }
        }
      }

      logElectionFlowServer('election-close-final-vote', 'close-election-finished', {
        correlationId: args.debug_correlation_id ?? null,
        electionId: args.id,
        agendaItemId: oldElection.agenda_item_id,
        outcome: assignmentResult.outcome,
        winnerUserIds: assignmentResult.winners
          .map(winner => winner.user_id)
          .filter((userId): userId is string => Boolean(userId)),
        seatCount: assignmentResult.seatCount,
        tiedCandidateIds: assignmentResult.tiedCandidateIds,
      });
    }
  }),
  castIndicativeElectionVote: defineMutator(
    createIndicativeElectorParticipationSchema,
    async ({ tx, ctx, args }) => {
      await requireRecentVotingPasswordVerification(tx, ctx.userID);
      await assertOnlineElectionVoteAllowed(tx, {
        electionId: args.election_id,
        userId: ctx.userID,
      });
      await mutators.elections.castIndicativeElectionVote.fn({ tx, ctx, args });
    }
  ),

  replaceIndicativeElectionVote: defineMutator(
    replaceIndicativeElectionVoteSchema,
    async ({ tx, ctx, args }) => {
      await requireRecentVotingPasswordVerification(tx, ctx.userID);
      await assertOnlineElectionVoteAllowed(tx, {
        electionId: args.participation.election_id,
        userId: ctx.userID,
      });
      await mutators.elections.replaceIndicativeElectionVote.fn({ tx, ctx, args });
    }
  ),

  castFinalElectionVote: defineMutator(
    createFinalElectorParticipationSchema,
    async ({ tx, ctx, args }) => {
      await requireRecentVotingPasswordVerification(tx, ctx.userID);
      await assertOnlineElectionVoteAllowed(tx, {
        electionId: args.election_id,
        userId: ctx.userID,
      });
      await mutators.elections.castFinalElectionVote.fn({ tx, ctx, args });
    }
  ),

  castFinalElectionVoteFull: defineMutator(
    castFinalElectionVoteFullSchema,
    async ({ tx, ctx, args }) => {
      await requireRecentVotingPasswordVerification(tx, ctx.userID);
      await assertOnlineElectionVoteAllowed(tx, {
        electionId: args.participation.election_id,
        userId: ctx.userID,
      });
      await mutators.elections.castFinalElectionVoteFull.fn({ tx, ctx, args });
    }
  ),

  upsertOfflineTally: defineMutator(upsertElectionOfflineTallySchema, async ({ tx, ctx, args }) => {
    await requireRecentVotingPasswordVerification(tx, ctx.userID);
    await assertOfflineElectionTallyWithinCap(tx, {
      electionId: args.election_id,
      phase: args.phase,
      counts: { [args.candidate_id]: args.count },
    });
    await mutators.elections.upsertOfflineTally.fn({ tx, ctx, args });
  }),
};
