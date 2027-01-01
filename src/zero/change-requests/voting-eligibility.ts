export const ACTIVE_INTERNAL_VOTER_STATUSES = ['active', 'collaborator', 'member', 'admin'];

interface AmendmentVotingCollaborator {
  status?: string | null;
  user_id?: string | null;
  user?: { id?: string | null } | null;
  role?: {
    action_rights?:
      | readonly {
          resource?: string | null;
          action?: string | null;
          amendment_id?: string | null;
          amendment?: { id?: string | null } | null;
        }[]
      | null;
  } | null;
}

export function getInternalChangeRequestVoterIds(
  collaborators: readonly AmendmentVotingCollaborator[],
  amendmentId: string,
  authorId?: string | null
): Set<string> {
  const voterIds = new Set<string>();
  // Amendment authors retain their voting right when a legacy amendment has no author role.
  if (authorId) voterIds.add(authorId);

  for (const collaborator of collaborators) {
    const userId = collaborator.user_id ?? collaborator.user?.id;
    if (
      typeof userId !== 'string' ||
      !ACTIVE_INTERNAL_VOTER_STATUSES.includes(collaborator.status ?? '')
    ) {
      continue;
    }

    const hasVoteRight = collaborator.role?.action_rights?.some(
      right =>
        right.resource === 'amendments' &&
        right.action === 'vote' &&
        (!right.amendment_id || right.amendment_id === amendmentId) &&
        (!right.amendment?.id || right.amendment.id === amendmentId)
    );
    if (hasVoteRight) voterIds.add(userId);
  }

  return voterIds;
}
