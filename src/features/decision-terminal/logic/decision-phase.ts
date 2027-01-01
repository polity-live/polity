import type { VotingPhase } from '@/features/vote-cast/logic/votePhaseHelpers';

export function normalizeDecisionVotingPhase(status?: string | null): VotingPhase {
  if (status === 'final') return 'final';
  if (
    status === 'closed' ||
    status === 'completed' ||
    status === 'runoff_required' ||
    status === 'no_winner'
  )
    return 'closed';
  return 'indication';
}

export function isIndicativeDecisionStatus(status?: string | null): boolean {
  return normalizeDecisionVotingPhase(status) === 'indication';
}
