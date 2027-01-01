import { featureThemeClassName } from '@/features/shared/theme';
/**
 * Pure helper functions for amendment wiki page.
 */

import type { AmendmentFullRow } from '@/zero/amendments/queries';
import { amendmentSupportChoice } from '@/zero/amendments/support-votes';
import { latestSupportVotesByUser } from '@/zero/votes/support-votes';

export function getSupportStatus(
  groupId: string,
  supportConfirmations: { group?: { id: string }; status?: string }[]
): 'active' | 'pending' | 'declined' {
  const confirmation = supportConfirmations.find(
    c => c.group?.id === groupId && c.status !== 'confirmed'
  );
  if (!confirmation) return 'active';
  if (confirmation.status === 'pending') return 'pending';
  if (confirmation.status === 'declined') return 'declined';
  return 'active';
}

type VotableAmendment = Pick<
  NonNullable<AmendmentFullRow>,
  'upvotes' | 'downvotes' | 'support_votes'
>;

export function deriveVoteState(amendment: VotableAmendment, userId: string | undefined) {
  const upvotes = amendment.upvotes ?? 0;
  const downvotes = amendment.downvotes ?? 0;
  const userVote = userId
    ? latestSupportVotesByUser(amendment.support_votes ?? []).get(userId)
    : undefined;
  const currentVoteValue = userVote ? amendmentSupportChoice(userVote.vote) : 0;

  return {
    score: upvotes - downvotes,
    upvotes,
    downvotes,
    supporterCount: upvotes,
    userVote,
    currentVoteValue,
    hasUpvoted: currentVoteValue === 1,
    hasDownvoted: currentVoteValue === -1,
  };
}

export const AMENDMENT_STATUS_COLORS: Record<string, string> = {
  passed: featureThemeClassName('amendmentAmendmentHelpersSuccessBadge'),
  rejected: featureThemeClassName('amendmentAmendmentHelpersDangerBadge'),
  vote_internal: featureThemeClassName('amendmentAmendmentHelpersWarningBadge'),
  event_final_closing_vote: featureThemeClassName('amendmentAmendmentHelpersWarningBadge'),
  suggest_internal: featureThemeClassName('amendmentAmendmentHelpersWarningBadgeAlpha'),
  suggest_event: featureThemeClassName('amendmentAmendmentHelpersWarningBadgeAlpha'),
  edit: featureThemeClassName('amendmentAmendmentHelpersInfoBadge'),
  view: featureThemeClassName('amendmentAmendmentHelpersNeutralBadge'),
};
