import { describe, expect, it } from 'vitest';

import { getElectionResult, getWinningCandidateIds } from '../getWinningCandidateIds';

function tally(id: string, finalCount: number, order_index?: number) {
  return { candidate: { id, order_index }, finalCount };
}

describe('election results', () => {
  it('distinguishes an empty election from a tied ballot', () => {
    expect(getElectionResult({ candidateStats: [tally('a', 0), tally('b', 0)] })).toEqual({
      winnerIds: [],
      tied: false,
    });
    expect(getElectionResult({ candidateStats: [tally('a', 3), tally('b', 3)] })).toEqual({
      winnerIds: [],
      tied: true,
    });
  });

  it('selects the leading candidate when no majority threshold or vote total is supplied', () => {
    expect(getWinningCandidateIds({ candidateStats: [tally('a', 2), tally('b', 3)] })).toEqual([
      'b',
    ]);
  });

  it.each([
    ['absolute', 3, 6, []],
    ['absolute', 4, 6, ['a']],
    ['two_thirds', 3, 6, []],
    ['two_thirds', 4, 6, ['a']],
  ] as const)(
    'applies %s majority to %i of %i votes, including ballots without a candidate choice',
    (majorityType, finalCount, totalFinalVotes, expectedWinners) => {
      expect(
        getElectionResult({
          candidateStats: [tally('a', finalCount), tally('b', 1)],
          electionMode: 'single',
          majorityType,
          totalFinalVotes,
        })
      ).toEqual({ winnerIds: expectedWinners, tied: false });
    }
  );

  it('reports a tie only when it crosses the last seat in a list election', () => {
    const candidateStats = [tally('third', 2), tally('second', 3, 1), tally('first', 3, 0)];
    expect(getElectionResult({ candidateStats, electionMode: 'list', seatCount: 2 })).toEqual({
      winnerIds: ['first', 'second'],
      tied: false,
    });
    expect(getElectionResult({ candidateStats, electionMode: 'list', seatCount: 1 })).toEqual({
      winnerIds: [],
      tied: true,
    });
  });
});
