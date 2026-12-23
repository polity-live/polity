import { getCanonicalVoteChoice } from '@/features/shared/ui/voting/voteChoiceLabels';

/**
 * Pure functions for computing amendment/discussion vote results.
 * Supports grouped indicative + final vote tallying with multiple majority types.
 *
 * Works with the new choice-based decision model:
 * - vote_choice rows define available options (default: Yes/No/Abstain)
 * - indicative_choice_decision / final_choice_decision rows record each voter's pick
 */

export type MajorityType = 'simple' | 'absolute' | 'two_thirds';
export type VoteResult = 'passed' | 'rejected' | 'tie';

export interface ChoiceInfo {
  id: string;
  label: string;
  order_index: number;
  semantic_key?: string | null;
}

export interface ChoiceDecision {
  choice_id: string;
}

export interface ChoiceOfflineTally {
  choice_id?: string | null;
  phase?: string | null;
  count?: number | null;
}

export interface ChoiceTally {
  choiceId: string;
  label: string;
  count: number;
  percent: number;
}

export interface VoteResultSummary {
  result: VoteResult;
  choiceTallies: ChoiceTally[];
  totalEligible: number;
  totalVoted: number;
  winningChoiceId: string | null;
  winningLabel: string | null;
  winningPercent: number | null;
  majorityType: MajorityType;
  unmetMajority?: { support: number; required: number };
}

type ChoiceRole = 'accept' | 'reject' | 'abstain';

const semanticRoles = new Map<string, ChoiceRole>([
  ['accept', 'accept'],
  ['support', 'accept'],
  ['reject', 'reject'],
  ['oppose', 'reject'],
  ['abstain', 'abstain'],
]);

const labelRoles = { yes: 'accept', no: 'reject', abstain: 'abstain' } as const;

export function resolveVoteChoices<
  T extends { label?: string | null; semantic_key?: string | null; order_index?: number | null },
>(choices: readonly T[]) {
  const keyedChoices = new Map<ChoiceRole, T>();
  const labeledChoices = new Map<ChoiceRole, T>();
  const remainingChoices: T[] = [];

  for (const choice of choices) {
    const keyRole = semanticRoles.get(choice.semantic_key?.trim().toLowerCase() ?? '');
    const canonicalLabel = getCanonicalVoteChoice(choice.label);
    const labelRole = canonicalLabel ? labelRoles[canonicalLabel] : undefined;
    if (keyRole) {
      if (!keyedChoices.has(keyRole)) keyedChoices.set(keyRole, choice);
    } else if (labelRole) {
      if (!labeledChoices.has(labelRole)) labeledChoices.set(labelRole, choice);
    } else {
      remainingChoices.push(choice);
    }
  }

  // Old ballots without recognizable choices used their option order.
  remainingChoices.sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0));
  const resolve = (role: ChoiceRole) =>
    keyedChoices.get(role) ?? labeledChoices.get(role) ?? remainingChoices.shift();

  return { accept: resolve('accept'), reject: resolve('reject'), abstain: resolve('abstain') };
}

/**
 * Tally final votes per choice from online decisions plus offline final tallies.
 */
export function tallyFinalChoiceResults(
  choices: readonly ChoiceInfo[],
  decisions: readonly ChoiceDecision[],
  offlineTallies?: readonly ChoiceOfflineTally[]
): ChoiceTally[] {
  const countsByChoiceId = new Map<string, number>();

  for (const decision of decisions) {
    countsByChoiceId.set(decision.choice_id, (countsByChoiceId.get(decision.choice_id) ?? 0) + 1);
  }

  if (offlineTallies) {
    for (const tally of offlineTallies) {
      if (tally.phase !== 'final' || !tally.choice_id) {
        continue;
      }

      countsByChoiceId.set(
        tally.choice_id,
        (countsByChoiceId.get(tally.choice_id) ?? 0) + (tally.count ?? 0)
      );
    }
  }

  const total = [...countsByChoiceId.values()].reduce((sum, count) => sum + count, 0) || 1;

  return choices.map(c => {
    const count = countsByChoiceId.get(c.id) ?? 0;
    return {
      choiceId: c.id,
      label: c.label,
      count,
      percent: Math.round((count / total) * 100),
    };
  });
}

/**
 * Determine the vote result based on the majority type and tallies.
 * The counts already reflect the resolved accept and reject choices.
 */
export function computeVoteResult(
  acceptCount: number,
  rejectCount: number,
  totalEligible: number,
  majorityType: MajorityType
): VoteResult {
  switch (majorityType) {
    case 'absolute': {
      if (acceptCount === rejectCount) return 'tie';
      return acceptCount > totalEligible / 2 ? 'passed' : 'rejected';
    }
    case 'two_thirds': {
      if (acceptCount === rejectCount) return 'tie';
      return acceptCount >= (totalEligible * 2) / 3 ? 'passed' : 'rejected';
    }
    default: {
      if (acceptCount > rejectCount) return 'passed';
      if (acceptCount < rejectCount) return 'rejected';
      return 'tie';
    }
  }
}

/**
 * Compute full vote results including percentages and winning choice.
 */
export function computeVoteResultSummary(
  choices: readonly ChoiceInfo[],
  decisions: readonly ChoiceDecision[],
  totalEligible: number,
  majorityType: MajorityType,
  offlineTallies?: readonly ChoiceOfflineTally[]
): VoteResultSummary {
  const tallies = tallyFinalChoiceResults(choices, decisions, offlineTallies);

  const { accept: acceptChoice, reject: rejectChoice } = resolveVoteChoices(choices);

  const acceptCount = acceptChoice
    ? (tallies.find(tally => tally.choiceId === acceptChoice.id)?.count ?? 0)
    : 0;
  const rejectCount = rejectChoice
    ? (tallies.find(tally => tally.choiceId === rejectChoice.id)?.count ?? 0)
    : 0;

  const result = computeVoteResult(acceptCount, rejectCount, totalEligible, majorityType);
  const totalVoted = tallies.reduce((sum, tally) => sum + tally.count, 0);

  let winningChoiceId: string | null = null;
  let winningLabel: string | null = null;
  let winningPercent: number | null = null;
  if (result === 'passed' && acceptChoice) {
    winningChoiceId = acceptChoice.id;
    winningLabel = acceptChoice.label;
    winningPercent = tallies.find(tally => tally.choiceId === acceptChoice.id)?.percent ?? null;
  } else if (result === 'rejected' && rejectChoice && rejectCount > acceptCount) {
    winningChoiceId = rejectChoice.id;
    winningLabel = rejectChoice.label;
    winningPercent = tallies.find(tally => tally.choiceId === rejectChoice.id)?.percent ?? null;
  }

  return {
    result,
    choiceTallies: tallies,
    totalEligible,
    totalVoted,
    winningChoiceId,
    winningLabel,
    winningPercent,
    majorityType,
    ...(result === 'rejected' && acceptCount > rejectCount && majorityType !== 'simple'
      ? {
          unmetMajority: {
            support: acceptCount,
            required:
              majorityType === 'absolute'
                ? Math.floor(totalEligible / 2) + 1
                : Math.ceil((totalEligible * 2) / 3),
          },
        }
      : {}),
  };
}
