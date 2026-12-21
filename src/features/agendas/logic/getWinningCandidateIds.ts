interface ElectionResultInput {
  candidateStats: readonly {
    candidate: { id: string; order_index?: number | null };
    finalCount: number;
  }[];
  electionMode?: 'single' | 'list' | null;
  seatCount?: number | null;
  majorityType?: string | null;
  totalFinalVotes?: number;
}

export function getElectionResult(args: ElectionResultInput): {
  winnerIds: string[];
  tied: boolean;
} {
  const positiveVoteCandidates = [...args.candidateStats]
    .filter(candidate => candidate.finalCount > 0)
    .sort((left, right) => {
      const voteDelta = right.finalCount - left.finalCount;
      if (voteDelta !== 0) {
        return voteDelta;
      }

      const orderDelta =
        (left.candidate.order_index ?? Number.MAX_SAFE_INTEGER) -
        (right.candidate.order_index ?? Number.MAX_SAFE_INTEGER);
      if (orderDelta !== 0) {
        return orderDelta;
      }

      return left.candidate.id.localeCompare(right.candidate.id);
    });

  if (positiveVoteCandidates.length === 0) {
    return { winnerIds: [], tied: false };
  }

  if (args.electionMode !== 'list') {
    // The empty case returned above, so index zero is present by construction.
    const winner = positiveVoteCandidates[0] as (typeof positiveVoteCandidates)[number];
    const runnerUp = positiveVoteCandidates[1];

    if (runnerUp && winner.finalCount === runnerUp.finalCount) {
      return { winnerIds: [], tied: true };
    }

    const totalVotes = args.totalFinalVotes ?? 0;
    if (
      (args.majorityType === 'absolute' && winner.finalCount <= totalVotes / 2) ||
      (args.majorityType === 'two_thirds' && winner.finalCount < (totalVotes * 2) / 3)
    ) {
      return { winnerIds: [], tied: false };
    }

    return { winnerIds: [winner.candidate.id], tied: false };
  }

  const resolvedSeatCount = Math.max(1, args.seatCount ?? 1);
  const winners = positiveVoteCandidates.slice(0, resolvedSeatCount);
  const boundaryWinner = winners[winners.length - 1];
  const nextCandidate = positiveVoteCandidates[winners.length];

  if (
    boundaryWinner &&
    nextCandidate &&
    boundaryWinner.finalCount > 0 &&
    boundaryWinner.finalCount === nextCandidate.finalCount
  ) {
    return { winnerIds: [], tied: true };
  }

  return { winnerIds: winners.map(candidate => candidate.candidate.id), tied: false };
}

export function getWinningCandidateIds(args: ElectionResultInput): string[] {
  return getElectionResult(args).winnerIds;
}
