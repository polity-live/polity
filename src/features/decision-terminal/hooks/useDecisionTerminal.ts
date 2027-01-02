'use client';

import { richTextToPlainText } from '@/features/shared/logic/richText';
import { useMemo, useCallback } from 'react';
import { useQuery } from '@/zero/observed-query';
import { useAgendaTimingState } from '@/zero/agendas/useAgendaState';
import { useAuth } from '@/providers/auth-provider';
import type {
  ElectionDecisionManagerRow,
  ElectionDecisionOverviewRow,
  ElectionViewerDecisionStateRow,
  ElectionWithDetailsRow,
} from '@/zero/elections/queries';
import { queries } from '@/zero/queries';
import { calculateElectionStats } from '@/features/agendas/hooks/useAgendaItemVoting';
import { getElectionResult } from '@/features/agendas/logic/getWinningCandidateIds';
import {
  computeVoteResultSummary,
  resolveVoteChoices,
} from '@/features/vote-cast/logic/computeVoteResults';
import { normalizeVoteMajorityType as normalizeMajorityType } from '@/features/votes/logic/computeVoteResult';
import { getFinalVoteElectorateSize } from '@/features/votes/logic/computeEligibleVoters';
import type {
  VoteDecisionManagerRow,
  VoteDecisionOverviewRow,
  VoteViewerDecisionStateRow,
  VoteWithDetailsRow,
} from '@/zero/votes/queries';
import type { DecisionItem } from '../ui/types';
import type { Visibility } from '@/features/auth/logic/checkEntityAccess';
import type { TrendData } from '../ui/TrendIndicator';
import { stripDelegateElectionMetadata } from '@/features/elections/logic/electionAssignmentMetadata';
import {
  getDecisionStatus,
  isUrgent,
  isClosingSoon,
  isOpeningSoon,
  isRecentlyClosed,
  generateDecisionId,
} from '../logic/decision-status';
import { normalizeDecisionVotingPhase } from '../logic/decision-phase';
import {
  getDecisionAgendaRuntimeTimes,
  resolveDecisionTiming,
  type DecisionAgendaTimingSource,
} from '../logic/decision-timing';
import {
  calculateSupportPercentage,
  calculateTrend,
  calculateTurnout,
} from '../logic/trend-calculation';
import { translateVoteChoiceLabel } from '../logic/voteChoiceTranslation';
import { useLanguageStore } from '@/features/shared/global-state/language.store';
import { translate as translateText } from '@/features/shared/hooks/use-translation';

export { normalizeMajorityType };

export function mapClosedVoteResult(
  result: 'passed' | 'rejected' | 'tie'
): Extract<DecisionItem['status'], 'passed' | 'failed' | 'tied'> {
  switch (result) {
    case 'rejected':
      return 'failed';
    case 'tie':
      return 'tied';
    case 'passed':
    default:
      return 'passed';
  }
}

interface VoteChoiceCountInput {
  choices?: readonly {
    id: string;
    label?: string | null;
    semantic_key?: string | null;
    order_index?: number | null;
  }[];
  indicative_decisions?: readonly { choice_id: string }[];
  final_decisions?: readonly { choice_id: string }[];
  offline_tallies?: readonly { phase: string; choice_id: string | null; count: number }[];
}

export function countVoteChoices(
  vote: VoteChoiceCountInput,
  decisionType: 'indicative' | 'final',
  { accept, reject, abstain } = resolveVoteChoices(vote.choices ?? [])
) {
  const decisions =
    decisionType === 'indicative' ? vote.indicative_decisions || [] : vote.final_decisions || [];
  const choiceCounts = new Map<string, number>();

  for (const decision of decisions) {
    const choiceId = decision.choice_id;
    choiceCounts.set(choiceId, (choiceCounts.get(choiceId) || 0) + 1);
  }
  for (const tally of vote.offline_tallies ?? []) {
    if (tally.phase === decisionType && tally.choice_id) {
      choiceCounts.set(tally.choice_id, (choiceCounts.get(tally.choice_id) ?? 0) + tally.count);
    }
  }

  return {
    support: accept ? (choiceCounts.get(accept.id) ?? 0) : 0,
    oppose: reject ? (choiceCounts.get(reject.id) ?? 0) : 0,
    abstain: abstain ? (choiceCounts.get(abstain.id) ?? 0) : 0,
  };
}

type ElectionCandidateRow = NonNullable<ElectionWithDetailsRow['candidates']>[number];

export function getUserFullName(user?: ElectionCandidateRow['user'] | null): string | null {
  const fullName = [user?.first_name, user?.last_name].filter(Boolean).join(' ').trim();
  return fullName || null;
}

export function getCandidateDisplayName(candidate: ElectionCandidateRow): string {
  return getUserFullName(candidate.user) || candidate.name?.trim() || 'Candidate';
}

const CONFIRMED_EVENT_ROLE_STATUSES = new Set(['active', 'member', 'admin', 'confirmed']);

export function hasConfirmedEventRole(
  event:
    | {
        participants?:
          | readonly {
              readonly user_id?: string | null;
              readonly status?: string | null;
              readonly participant_roles?: readonly unknown[] | null;
            }[]
          | null;
      }
    | null
    | undefined,
  userId?: string
) {
  if (!event || !userId) return false;

  return (event.participants ?? []).some(
    participant =>
      participant.user_id === userId &&
      CONFIRMED_EVENT_ROLE_STATUSES.has(participant.status ?? '') &&
      (participant.participant_roles?.length ?? 0) > 0
  );
}

export function mergeDecisionAgendaTimingSource(
  agendaItem: DecisionAgendaTimingSource | null | undefined,
  calculatedAgendaItem: DecisionAgendaTimingSource | null | undefined
): DecisionAgendaTimingSource | null {
  if (!agendaItem && !calculatedAgendaItem) {
    return null;
  }

  return {
    status: calculatedAgendaItem?.status ?? agendaItem?.status,
    duration: calculatedAgendaItem?.duration ?? agendaItem?.duration,
    activated_at: calculatedAgendaItem?.activated_at ?? agendaItem?.activated_at,
    completed_at: calculatedAgendaItem?.completed_at ?? agendaItem?.completed_at,
    start_time: calculatedAgendaItem?.start_time ?? agendaItem?.start_time,
    end_time: calculatedAgendaItem?.end_time ?? agendaItem?.end_time,
    calculated_start_time: calculatedAgendaItem?.calculated_start_time,
    calculated_end_time: calculatedAgendaItem?.calculated_end_time,
  };
}

export function dedupeRowsById<T extends { id: string }>(rows: readonly T[]): T[] {
  const seen = new Set<string>();
  return rows.filter(row => {
    if (seen.has(row.id)) return false;
    seen.add(row.id);
    return true;
  });
}

export function compareDecisionItems(a: DecisionItem, b: DecisionItem): number {
  const bucketOrder = { active: 0, future: 1, past: 2 } as const;
  const leftBucket = a.temporalBucket ?? (a.isClosed ? 'past' : 'active');
  const rightBucket = b.temporalBucket ?? (b.isClosed ? 'past' : 'active');

  if (leftBucket !== rightBucket) {
    return bucketOrder[leftBucket] - bucketOrder[rightBucket];
  }

  if (leftBucket === 'future') {
    return (
      new Date(a.sortStartsAt ?? a.startsAt ?? a.endsAt).getTime() -
      new Date(b.sortStartsAt ?? b.startsAt ?? b.endsAt).getTime()
    );
  }

  if (leftBucket === 'past') {
    return (
      new Date(b.sortEndsAt ?? b.endsAt).getTime() - new Date(a.sortEndsAt ?? a.endsAt).getTime()
    );
  }

  return (
    new Date(a.sortEndsAt ?? a.endsAt).getTime() - new Date(b.sortEndsAt ?? b.endsAt).getTime()
  );
}

// Re-export DecisionItem for use in other hooks
export type { DecisionItem } from '../ui/types';

export interface UseDecisionTerminalOptions {
  /** Only include decisions from these group IDs */
  groupIds?: string[];
  /** Include recently closed (last N days) */
  recentlyClosedDays?: number;
}

export interface UseDecisionTerminalReturn {
  decisions: DecisionItem[];
  isLoading: boolean;
  error: Error | null;
  urgentCount: number;
  activeCount: number;
  recentlyClosedCount: number;
  refetch: () => void;
}

// An agenda estimate or the row's update timestamp is not a ballot deadline.
// An active ballot must never be shown as passed just because that date elapsed.
function openStatus(endsAt: Date, estimated: boolean) {
  const status = getDecisionStatus(endsAt);
  return estimated && status === 'passed' ? 'open' : status;
}

/**
 * Hook to fetch and manage Decision Terminal data
 */
export function useDecisionTerminal(
  options: UseDecisionTerminalOptions = {}
): UseDecisionTerminalReturn {
  const { user } = useAuth();
  // Choice labels and fallback titles are localized while building the rows.
  const language = useLanguageStore(state => state.language);
  const groupIds = useMemo(
    () => Array.from(new Set(options.groupIds ?? [])).sort(),
    [options.groupIds]
  );

  const [electionOverviewData, electionOverviewResult] = useQuery(
    queries.elections.decisionOverviewPage({
      status: undefined,
      statuses: [],
      groupIds,
      query: '',
      limit: 100,
      start: null,
      dir: 'forward',
    })
  );
  const [voteOverviewData, voteOverviewResult] = useQuery(
    queries.votes.decisionOverviewPage({
      status: undefined,
      statuses: [],
      groupIds,
      query: '',
      limit: 100,
      start: null,
      dir: 'forward',
    })
  );

  const overviewsSettled =
    electionOverviewResult.type !== 'unknown' && voteOverviewResult.type !== 'unknown';
  const electionOverviewRows = (electionOverviewData ?? []) as ElectionDecisionOverviewRow[];
  const voteOverviewRows = (voteOverviewData ?? []) as VoteDecisionOverviewRow[];
  const electionIds = useMemo(
    () => (overviewsSettled ? electionOverviewRows.map(row => row.id).sort() : []),
    [electionOverviewRows, overviewsSettled]
  );
  const voteIds = useMemo(
    () => (overviewsSettled ? voteOverviewRows.map(row => row.id).sort() : []),
    [overviewsSettled, voteOverviewRows]
  );

  const shouldLoadElectionRestrictedState = Boolean(user?.id && electionIds.length > 0);
  const shouldLoadVoteRestrictedState = Boolean(user?.id && voteIds.length > 0);
  const [electionManagerData, electionManagerResult] = useQuery(
    shouldLoadElectionRestrictedState
      ? queries.elections.decisionManagerProjection({ ids: electionIds })
      : undefined
  );
  const [electionViewerData, electionViewerResult] = useQuery(
    shouldLoadElectionRestrictedState
      ? queries.elections.viewerDecisionState({ ids: electionIds })
      : undefined
  );
  const [voteManagerData, voteManagerResult] = useQuery(
    shouldLoadVoteRestrictedState
      ? queries.votes.decisionManagerProjection({ ids: voteIds })
      : undefined
  );
  const [voteViewerData, voteViewerResult] = useQuery(
    shouldLoadVoteRestrictedState ? queries.votes.viewerDecisionState({ ids: voteIds }) : undefined
  );

  const canReadElectionResults = Boolean(user?.id && electionManagerResult.type === 'complete');
  const canReadVoteResults = Boolean(user?.id && voteManagerResult.type === 'complete');
  const electionResultsPending = Boolean(
    user?.id && (!overviewsSettled || electionManagerResult.type === 'unknown')
  );
  const voteResultsPending = Boolean(
    user?.id && (!overviewsSettled || voteManagerResult.type === 'unknown')
  );

  const electionRows = useMemo(() => {
    const managersById = new Map(
      ((electionManagerData ?? []) as ElectionDecisionManagerRow[]).map(row => [row.id, row])
    );
    const viewerRowsByElectionId = new Map<string, ElectionViewerDecisionStateRow[]>();
    for (const row of (electionViewerData ?? []) as ElectionViewerDecisionStateRow[]) {
      const rows = viewerRowsByElectionId.get(row.election_id) ?? [];
      rows.push(row);
      viewerRowsByElectionId.set(row.election_id, rows);
    }

    return electionOverviewRows.map(overview => {
      const manager = canReadElectionResults ? managersById.get(overview.id) : undefined;
      return {
        ...overview,
        resultsState: manager ? undefined : electionResultsPending ? 'loading' : 'unavailable',
        offline_tallies: manager?.offline_tallies ?? [],
        electors: dedupeRowsById([
          ...(manager?.electors ?? []),
          ...(viewerRowsByElectionId.get(overview.id) ?? []),
        ]),
        indicative_selections: manager?.indicative_selections ?? [],
        final_selections: manager?.final_selections ?? [],
      } as unknown as ElectionWithDetailsRow & Pick<DecisionItem, 'resultsState'>;
    });
  }, [
    canReadElectionResults,
    electionManagerData,
    electionOverviewRows,
    electionResultsPending,
    electionViewerData,
  ]);

  const voteRows = useMemo(() => {
    const managersById = new Map(
      ((voteManagerData ?? []) as VoteDecisionManagerRow[]).map(row => [row.id, row])
    );
    const viewerRowsByVoteId = new Map<string, VoteViewerDecisionStateRow[]>();
    for (const row of (voteViewerData ?? []) as VoteViewerDecisionStateRow[]) {
      const rows = viewerRowsByVoteId.get(row.vote_id) ?? [];
      rows.push(row);
      viewerRowsByVoteId.set(row.vote_id, rows);
    }

    return voteOverviewRows.map(overview => {
      const manager = canReadVoteResults ? managersById.get(overview.id) : undefined;
      return {
        ...overview,
        resultsState: manager ? undefined : voteResultsPending ? 'loading' : 'unavailable',
        offline_tallies: manager?.offline_tallies ?? [],
        voters: dedupeRowsById([
          ...(manager?.voters ?? []),
          ...(viewerRowsByVoteId.get(overview.id) ?? []),
        ]),
        indicative_decisions: manager?.indicative_decisions ?? [],
        final_decisions: manager?.final_decisions ?? [],
      } as unknown as VoteWithDetailsRow & Pick<DecisionItem, 'resultsState'>;
    });
  }, [canReadVoteResults, voteManagerData, voteOverviewRows, voteResultsPending, voteViewerData]);

  const agendaEventIds = useMemo(() => {
    const eventIds = new Set<string>();

    for (const election of electionRows) {
      const eventId = election.agenda_item?.event?.id;
      if (eventId) {
        eventIds.add(eventId);
      }
    }

    for (const vote of voteRows) {
      const eventId = vote.agenda_item?.event?.id;
      if (eventId) {
        eventIds.add(eventId);
      }
    }

    return Array.from(eventIds).sort();
  }, [electionRows, voteRows]);

  const { agendaItems, isLoading: agendaLoading } = useAgendaTimingState(
    agendaEventIds.length > 0 ? agendaEventIds : undefined
  );

  const agendaItemsById = useMemo(() => {
    return new Map(agendaItems.map(item => [item.id, item]));
  }, [agendaItems]);

  const restrictedElectionStateLoading =
    shouldLoadElectionRestrictedState &&
    (electionManagerResult.type === 'unknown' || electionViewerResult.type === 'unknown');
  const restrictedVoteStateLoading =
    shouldLoadVoteRestrictedState &&
    (voteManagerResult.type === 'unknown' || voteViewerResult.type === 'unknown');
  const isLoading =
    !overviewsSettled ||
    restrictedElectionStateLoading ||
    restrictedVoteStateLoading ||
    agendaLoading;

  const decisions = useMemo(() => {
    const items: DecisionItem[] = [];
    const now = new Date();

    const elections = electionRows;
    elections.forEach((election, index) => {
      const calculatedAgendaItem = election.agenda_item?.id
        ? agendaItemsById.get(election.agenda_item.id)
        : undefined;

      const agendaTimingSource = mergeDecisionAgendaTimingSource(
        election.agenda_item,
        calculatedAgendaItem
      );
      const decisionTimes = getDecisionAgendaRuntimeTimes({
        agendaItem: agendaTimingSource,
        closingEndTime: election.closing_end_time,
        createdAt: election.created_at,
        updatedAt: election.updated_at,
        fallbackNow: now,
      });
      const { startsAt, endsAt, sortStartsAt, sortEndsAt, hasExplicitClosingEnd } = decisionTimes;

      const phase = normalizeDecisionVotingPhase(election.status);
      const isIndicationPhase = phase === 'indication';
      const totalElectors =
        (election.electors?.length ?? 0) + (election.offline_electorate_size ?? 0);
      const {
        candidates: candidateStats,
        totalFinal,
        totalIndicative,
      } = calculateElectionStats(
        (election.candidates ?? []).filter(candidate => candidate.status !== 'withdrawn'),
        election.indicative_selections,
        election.final_selections,
        election.offline_tallies
      );
      const electionMode =
        election.election_mode === 'list' || election.election_mode === 'single'
          ? election.election_mode
          : null;
      const timing = resolveDecisionTiming({
        phase,
        startsAt,
        endsAt,
        hasExplicitClosingEnd,
      });
      const { isActiveDecision, isFutureDecision, isEnded, temporalBucket } = timing;
      const currentSelectionCount = isEnded || !isIndicationPhase ? totalFinal : totalIndicative;
      const turnout = totalElectors
        ? calculateTurnout(currentSelectionCount, totalElectors)
        : undefined;

      let winnerIds: string[] = [];
      let closedStatus: 'elected' | 'tied' | 'closed' = 'closed';
      if (election.status === 'runoff_required') {
        closedStatus = 'tied';
      } else if (!election.resultsState && phase === 'closed' && election.status !== 'no_winner') {
        const result = getElectionResult({
          candidateStats,
          electionMode,
          seatCount: election.seat_count,
          majorityType: election.majority_type,
          totalFinalVotes: totalFinal,
        });
        winnerIds = result.winnerIds;
        if (result.tied) closedStatus = 'tied';
        else if (winnerIds.length > 0) closedStatus = 'elected';
      }

      const candidateSummaries = candidateStats.map(stats => ({
        id: stats.candidate.id,
        name: getCandidateDisplayName(stats.candidate),
        avatarUrl: stats.candidate.image_url ?? stats.candidate.user?.avatar ?? undefined,
        votes: election.resultsState ? undefined : stats.finalCount,
        isWinner: winnerIds.includes(stats.candidate.id),
        indicationVotes: stats.indicativeCount || undefined,
        indicationPercentage: totalIndicative > 0 ? stats.indicativePercentage : undefined,
        actualPercentage: totalFinal > 0 ? stats.finalPercentage : undefined,
      }));
      const winner =
        winnerIds.length === 1
          ? candidateSummaries.find(candidate => candidate.id === winnerIds[0])
          : undefined;
      const isEstimatedEnd = isActiveDecision && !hasExplicitClosingEnd;
      const status = isEnded ? closedStatus : openStatus(endsAt, isEstimatedEnd);
      const agendaItemId = election.agenda_item?.id;
      const agendaEventId = election.agenda_item?.event?.id;
      const confirmedEventRole = hasConfirmedEventRole(election.agenda_item?.event, user?.id);
      const electionHref =
        agendaItemId && agendaEventId ? `/event/${agendaEventId}/agenda/${agendaItemId}` : '#';
      const electorId = election.electors?.find(elector => elector.user_id === user?.id)?.id;

      items.push({
        id: generateDecisionId('election', index + 1),
        sourceId: election.id,
        type: 'election',
        title: election.title || translateText('common.entities.election'),
        body:
          election.role?.name ||
          election.agenda_item?.event?.title ||
          translateText('common.entities.election'),
        endsAt,
        startsAt,
        sortStartsAt,
        sortEndsAt,
        isEstimatedEnd,
        temporalBucket,
        isActiveDecision,
        isFutureDecision,
        status,
        resultsState: election.resultsState,
        isClosed: isEnded,
        isClosingSoon: isActiveDecision && isClosingSoon(endsAt),
        isOpeningSoon: isFutureDecision && startsAt ? isOpeningSoon(startsAt) : false,
        isRecentlyClosed: isEnded ? isRecentlyClosed(endsAt) : false,
        isUrgent: isActiveDecision && isUrgent(endsAt),
        visibility: (election.visibility as Visibility) ?? 'public',
        trend: { direction: 'stable', percentage: 0 },
        ...(election.resultsState
          ? {}
          : { votedCount: currentSelectionCount, totalMembers: totalElectors, turnout }),
        winnerName: winner?.name,
        href: electionHref,
        summary: stripDelegateElectionMetadata(election.description) || undefined,
        eventId: agendaEventId,
        agendaItemId,
        electionId: election.id,
        phase,
        ballotVisibility: election.ballot_visibility ?? null,
        electorId,
        canOpenVoteDialog: Boolean(agendaEventId && agendaItemId && isActiveDecision),
        eventRoleFilterApplies: Boolean(agendaEventId),
        hasConfirmedEventRole: confirmedEventRole,
        maxVotes: election.max_votes ?? 1,
        electionMode,
        seatCount: election.seat_count ?? null,
        candidates: candidateSummaries,
        // Indication phase data
        isIndicationPhase,
        agendaItem:
          agendaItemId && agendaEventId
            ? {
                id: agendaItemId,
                name: election.agenda_item?.title || election.title || 'Election',
                href: electionHref,
              }
            : undefined,
      });
    });

    const votes = voteRows;
    votes.forEach((vote, index) => {
      const calculatedAgendaItem = vote.agenda_item?.id
        ? agendaItemsById.get(vote.agenda_item.id)
        : undefined;

      const agendaTimingSource = mergeDecisionAgendaTimingSource(
        vote.agenda_item,
        calculatedAgendaItem
      );
      const decisionTimes = getDecisionAgendaRuntimeTimes({
        agendaItem: agendaTimingSource,
        closingEndTime: vote.closing_end_time,
        createdAt: vote.created_at,
        updatedAt: vote.updated_at,
        fallbackNow: now,
      });
      const {
        startsAt: voteStartsAt,
        endsAt,
        sortStartsAt,
        sortEndsAt,
        hasExplicitClosingEnd,
      } = decisionTimes;

      const phase = normalizeDecisionVotingPhase(vote.status);
      const isIndicationPhase = phase === 'indication';
      const timing = resolveDecisionTiming({
        phase,
        startsAt: voteStartsAt,
        endsAt,
        hasExplicitClosingEnd,
      });
      const { isActiveDecision, isFutureDecision, isEnded, temporalBucket } = timing;
      const voteChoices = vote.choices ?? [];
      const choiceRoles = resolveVoteChoices(voteChoices);
      const choices = voteChoices.map((choice, index) => ({
        id: choice.id,
        label: translateVoteChoiceLabel(choice, index),
      }));
      const choiceLabel = (id?: string) => choices.find(choice => choice.id === id)?.label;
      const finalVotes = countVoteChoices(vote, 'final', choiceRoles);
      const indicationVotes = countVoteChoices(vote, 'indicative', choiceRoles);
      const offlineCounts = { indicative: 0, final: 0 };
      for (const { phase: tallyPhase, count } of vote.offline_tallies ?? []) {
        if (tallyPhase === 'indicative' || tallyPhase === 'final')
          offlineCounts[tallyPhase] += count ?? 0;
      }
      const indicativeCount = (vote.indicative_decisions?.length ?? 0) + offlineCounts.indicative;
      const hasIndicationData = isIndicationPhase || indicativeCount > 0;
      const currentVotes = isIndicationPhase ? indicationVotes : finalVotes;
      const finalVoteCount = (vote.final_decisions?.length ?? 0) + offlineCounts.final;
      const totalMembers = getFinalVoteElectorateSize(vote, finalVoteCount);
      const votedCount = isIndicationPhase ? indicativeCount : finalVoteCount;
      const turnout = totalMembers ? calculateTurnout(votedCount, totalMembers) : undefined;
      const supportPercentage = calculateSupportPercentage(
        isEnded || !isIndicationPhase ? finalVotes : currentVotes
      );
      const indicationSupportPercentage = hasIndicationData
        ? calculateSupportPercentage(indicationVotes)
        : undefined;
      const voteResultSummary =
        !vote.resultsState && isEnded && vote.choices && vote.choices.length > 0
          ? computeVoteResultSummary(
              vote.choices.map((choice, choiceIndex) => ({
                id: choice.id,
                semantic_key: choice.semantic_key,
                label:
                  choice.label ||
                  translateText('common.formats.numberedChoice', {
                    number: choiceIndex + 1,
                  }),
                order_index: choice.order_index ?? choiceIndex,
              })),
              vote.final_decisions,
              totalMembers,
              normalizeMajorityType(vote.majority_type),
              vote.offline_tallies
            )
          : null;
      const isEstimatedEnd = isActiveDecision && !hasExplicitClosingEnd;
      const status = isEnded
        ? voteResultSummary
          ? mapClosedVoteResult(voteResultSummary.result)
          : 'closed'
        : openStatus(endsAt, isEstimatedEnd);
      const agendaItemId = vote.agenda_item?.id;
      const agendaEventId = vote.agenda_item?.event?.id;
      const confirmedEventRole = hasConfirmedEventRole(vote.agenda_item?.event, user?.id);
      const voterId = vote.voters?.find(voter => voter.user_id === user?.id)?.id;
      const trend: TrendData =
        !isIndicationPhase && hasIndicationData
          ? calculateTrend(finalVotes, indicationVotes)
          : { direction: 'stable', percentage: 0 };
      const voteTitle = vote.title || vote.agenda_item?.title || vote.amendment?.title || 'Vote';
      const voteBody = vote.agenda_item?.event?.title || vote.amendment?.title || 'Vote';

      items.push({
        id: generateDecisionId('vote', index + 1),
        sourceId: vote.id,
        type: 'vote',
        title: voteTitle,
        body: voteBody,
        endsAt,
        startsAt: voteStartsAt,
        sortStartsAt,
        sortEndsAt,
        isEstimatedEnd,
        temporalBucket,
        isActiveDecision,
        isFutureDecision,
        status,
        resultsState: vote.resultsState,
        isClosed: isEnded,
        isClosingSoon: isActiveDecision && isClosingSoon(endsAt),
        isOpeningSoon: isFutureDecision && voteStartsAt ? isOpeningSoon(voteStartsAt) : false,
        isRecentlyClosed: isEnded ? isRecentlyClosed(endsAt) : false,
        isUrgent: isActiveDecision && isUrgent(endsAt),
        visibility: (vote.visibility as Visibility) ?? 'public',
        trend,
        ...(vote.resultsState
          ? {}
          : {
              votes: currentVotes,
              voteChoiceLabels: {
                support: choiceLabel(choiceRoles.accept?.id),
                oppose: choiceLabel(choiceRoles.reject?.id),
                abstain: choiceLabel(choiceRoles.abstain?.id),
              },
              turnout,
              totalMembers,
              votedCount,
              supportPercentage,
              indicationVotes: hasIndicationData ? indicationVotes : undefined,
              indicationSupportPercentage,
            }),
        href:
          agendaItemId && agendaEventId
            ? `/event/${agendaEventId}/agenda/${agendaItemId}`
            : vote.amendment?.id
              ? `/amendment/${vote.amendment.id}`
              : '#',
        summary: richTextToPlainText(vote.description) || undefined,
        eventId: agendaEventId,
        agendaItemId,
        voteId: vote.id,
        phase,
        ballotVisibility: vote.ballot_visibility ?? null,
        voterId,
        canOpenVoteDialog: Boolean(agendaEventId && agendaItemId && isActiveDecision),
        eventRoleFilterApplies: Boolean(agendaEventId),
        hasConfirmedEventRole: confirmedEventRole,
        choices,
        entity: vote.amendment?.id
          ? {
              id: vote.amendment.id,
              name: vote.amendment.title || voteTitle,
              type: 'amendment',
              href: `/amendment/${vote.amendment.id}`,
            }
          : undefined,
        agendaItem:
          agendaItemId && agendaEventId
            ? {
                id: agendaItemId,
                name: vote.agenda_item?.title || voteTitle,
                href: `/event/${agendaEventId}/agenda/${agendaItemId}`,
              }
            : undefined,
        isIndicationPhase,
      });
    });

    items.sort(compareDecisionItems);

    return items;
  }, [agendaItemsById, electionRows, language, user?.id, voteRows]);

  const error = null;

  // Calculate counts
  const urgentCount = useMemo(
    () => decisions.filter(d => !d.isClosed && d.isUrgent).length,
    [decisions]
  );

  const activeCount = useMemo(() => decisions.filter(d => d.isActiveDecision).length, [decisions]);

  const recentlyClosedCount = useMemo(() => decisions.filter(d => d.isClosed).length, [decisions]);

  // Refetch function (placeholder for real implementation)
  const refetch = useCallback(() => {
    // InstantDB useQuery updates automatically; keep placeholder for API parity.
  }, []);

  return {
    decisions,
    isLoading,
    error,
    urgentCount,
    activeCount,
    recentlyClosedCount,
    refetch,
  };
}
