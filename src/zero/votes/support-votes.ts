export function latestSupportVotesByUser<
  T extends { id: string; user_id: string; created_at: number },
>(votes: readonly T[]): ReadonlyMap<string, T> {
  const latest = new Map<string, T>();
  for (const vote of votes) {
    const previous = latest.get(vote.user_id);
    if (
      !previous ||
      vote.created_at > previous.created_at ||
      (vote.created_at === previous.created_at && vote.id > previous.id)
    ) {
      latest.set(vote.user_id, vote);
    }
  }
  return latest;
}
