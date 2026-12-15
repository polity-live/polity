import { createHash } from 'node:crypto';
import type { Transaction } from '@rocicorp/zero';
import { throwAppError } from '@/features/shared/errors';
import { getAgendaDisplayTimes } from '@/features/agendas/logic/getAgendaDisplayTimes';
import { getAgendaDurationMinutes, getValidTimestamp } from '../agendas/agenda-times';
import { isClosingVoteTimelineItem } from '../agendas/vote-step-kind';
import { resolveFinalElectionResults } from '../elections/server-mutators';
import { zql, type Schema } from '../schema';
import { summarizeFinalVoteResult } from '../votes/server-mutators';
import { VOTE_PURPOSE } from '../votes/vote-workflow';
import type { ProtocolResult, ProtocolSnapshot } from './schema';
import { readProtocolDocument } from './storage.server';

type ProtocolTransaction = Transaction<Schema>;

const pending: ProtocolResult = { kind: 'pending' };

function isShareableResult(visibility: string) {
  return visibility === 'public' || visibility === 'authenticated';
}

function actualTime(value: number | null | undefined) {
  return value && value > 0 ? value : null;
}

export function protocolSnapshotHash(snapshot: ProtocolSnapshot) {
  return createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
}

export async function buildProtocolSnapshot(
  tx: ProtocolTransaction,
  eventId: string,
  includeOpenSpeakers = false
): Promise<ProtocolSnapshot> {
  const [event, items, draft] = await Promise.all([
    tx.run(zql.event.where('id', eventId).one()),
    tx.run(
      zql.agenda_item
        .where('event_id', eventId)
        .orderBy('order_index', 'asc')
        .orderBy('id', 'asc')
        .related('lead_user', person =>
          person.where('visibility', 'IN', ['public', 'authenticated'])
        )
        .related('speaker_list', list =>
          list
            .orderBy('order_index', 'asc')
            .orderBy('id', 'asc')
            .related('user', person =>
              person.where('visibility', 'IN', ['public', 'authenticated'])
            )
        )
        .related('votes', query => query.orderBy('created_at', 'asc').orderBy('id', 'asc'))
        .related('change_request_timeline')
        .related('election', query =>
          query
            .orderBy('created_at', 'asc')
            .orderBy('id', 'asc')
            .related('candidates', candidates =>
              candidates
                .orderBy('order_index', 'asc')
                .orderBy('id', 'asc')
                .related('user', user =>
                  user.where('visibility', 'IN', ['public', 'authenticated'])
                )
            )
            .related('offline_tallies')
            .related('final_selections')
        )
    ),
    tx.run(zql.event_protocol.where('event_id', eventId).one()),
  ]);
  if (!event) throwAppError('resource_not_found');

  const { sections } = draft ? await readProtocolDocument(tx, draft.document_id) : { sections: [] };
  const notesByItem = new Map(sections.map(note => [note.agendaItemId, note.children]));
  let plannedStart = getValidTimestamp(event.start_date);
  return {
    title: event.title ?? null,
    startAt: event.start_date ?? null,
    timeZone: event.timezone ?? null,
    items: await Promise.all(
      items.map(async item => {
        const plannedStartAt = plannedStart ?? null;
        const plannedEndAt =
          plannedStart === undefined
            ? null
            : plannedStart + getAgendaDurationMinutes(item) * 60_000;
        plannedStart = plannedEndAt ?? undefined;
        const { actualStartTime, actualEndTime } = getAgendaDisplayTimes(item);
        const timelineByVote = new Map(
          item.change_request_timeline.map(step => [step.vote_id, step])
        );
        const decisionVotes = item.votes.filter(vote => {
          const timelineStep = timelineByVote.get(vote.id);
          return (
            isShareableResult(vote.visibility) &&
            (timelineStep
              ? isClosingVoteTimelineItem(timelineStep)
              : vote.purpose !== VOTE_PURPOSE.changeRequest &&
                vote.purpose !== VOTE_PURPOSE.mergeVariant)
          );
        });

        const voteResults = await Promise.all(
          decisionVotes.map(async (vote): Promise<ProtocolResult> => {
            if (vote.status !== 'closed') return pending;
            const result = await summarizeFinalVoteResult(tx, vote);
            return {
              kind: 'vote',
              outcome: result.result,
              tallies: result.tallies,
            };
          })
        );
        const electionResults = item.election
          .filter(election => isShareableResult(election.visibility))
          .map((election): ProtocolResult => {
            if (election.status !== 'closed') return pending;
            const { resolution, seatCount } = resolveFinalElectionResults(election);
            const recordedWinner =
              seatCount === 1 &&
              election.candidates.find(candidate => candidate.id === election.winner_candidate_id);
            if (!recordedWinner && resolution.requiresRunoff) return pending;

            const tallies = election.candidates
              .filter(candidate => candidate.status !== 'declined')
              .map(candidate => ({
                id: candidate.id,
                label:
                  candidate.name?.trim() ||
                  [candidate.user?.first_name, candidate.user?.last_name]
                    .filter(Boolean)
                    .join(' ') ||
                  candidate.user?.handle ||
                  null,
                count: resolution.voteCountByCandidateId.get(candidate.id) ?? 0,
              }));
            const winners = recordedWinner ? [recordedWinner] : resolution.winners;
            const labelsByCandidate = new Map(
              tallies.map(candidate => [candidate.id, candidate.label])
            );
            return {
              kind: 'election',
              winners: winners.map(winner => labelsByCandidate.get(winner.id) ?? null),
              tallies: tallies.map(({ label, count }) => ({ label, count })),
            };
          });

        return {
          id: item.id,
          title: item.title ?? null,
          status: item.status ?? null,
          activatedAt: actualStartTime ?? null,
          completedAt: actualEndTime ?? null,
          plannedStartAt,
          plannedEndAt,
          leadName: displayName(item.lead_user),
          speakers: item.speaker_list
            .filter(speaker => includeOpenSpeakers || speaker.completed)
            .map(speaker => ({
              id: speaker.id,
              name: displayName(speaker.user),
              completed: speaker.completed,
              startAt: actualTime(speaker.start_time),
              endAt: actualTime(speaker.end_time),
            })),
          note: notesByItem.get(item.id) ?? null,
          results: [...voteResults, ...electionResults],
        };
      })
    ),
  };
}

function displayName(
  person?: {
    first_name?: string | null;
    last_name?: string | null;
    handle?: string | null;
  } | null
) {
  return (
    [person?.first_name, person?.last_name].filter(Boolean).join(' ') || person?.handle || null
  );
}
