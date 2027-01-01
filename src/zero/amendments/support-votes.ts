import type { Transaction } from '@rocicorp/zero';
import { zql, type Schema } from '../schema';
import type { SetAmendmentSupportVote } from '../votes/schema';
import { latestSupportVotesByUser } from '../votes/support-votes';

export function amendmentSupportChoice(vote: number | null): -1 | 0 | 1 {
  if (vote === 0) return 0;
  return vote !== null && vote < 0 ? -1 : 1;
}

export async function applyAmendmentSupportVote(
  tx: Transaction<Schema>,
  userId: string,
  args: SetAmendmentSupportVote
) {
  const votes = await tx.run(
    zql.amendment_support_vote.where('amendment_id', args.amendment_id).where('user_id', userId)
  );
  const latest = latestSupportVotesByUser(votes).get(userId);
  const previous = latest ? amendmentSupportChoice(latest.vote) : 0;

  for (const vote of votes) {
    if (args.vote === 0 || vote.id !== latest?.id) {
      await tx.mutate.amendment_support_vote.delete({ id: vote.id });
    }
  }
  if (args.vote !== 0) {
    if (!latest) {
      await tx.mutate.amendment_support_vote.insert({
        ...args,
        user_id: userId,
        created_at: Date.now(),
      });
    } else if (latest.vote !== args.vote) {
      await tx.mutate.amendment_support_vote.update({ id: latest.id, vote: args.vote });
    }
  }

  if (tx.location === 'client' && previous !== args.vote) {
    const amendment = await tx.run(zql.amendment.where('id', args.amendment_id).one());
    if (amendment) {
      await tx.mutate.amendment.update({
        id: args.amendment_id,
        upvotes: Math.max(
          0,
          (amendment.upvotes ?? 0) + Number(args.vote === 1) - Number(previous === 1)
        ),
        downvotes: Math.max(
          0,
          (amendment.downvotes ?? 0) + Number(args.vote === -1) - Number(previous === -1)
        ),
      });
    }
  }

  return previous;
}
