import { describe, expect, it, vi } from 'vitest';

import { amendmentSharedMutators } from '../shared-mutators';
import { applyAmendmentSupportVote } from '../support-votes';

function createTx() {
  const operation = { insert: vi.fn(), update: vi.fn(), delete: vi.fn() };
  return {
    location: 'client',
    run: vi.fn().mockResolvedValue(null),
    mutate: new Proxy({}, { get: () => operation }),
    operation,
  };
}

const args = {
  id: 'record-1',
  amendment_id: 'amendment-1',
  group_id: 'group-1',
  status: 'active',
  amendment: { id: 'amendment-1', title: 'Test amendment' },
};

describe('amendment shared mutator LSF adapters', () => {
  it('executes every remaining persistence and server-delegation adapter', async () => {
    const tx = createTx();
    const input = { tx: tx as any, ctx: { userID: 'user-1' }, args: args as any };
    const names = [
      'createFull',
      'update',
      'delete',
      'addCollaborator',
      'removeCollaborator',
      'deleteCityDesign',
      'finalizeInternalChangeRequestVote',
      'finalizeExpiredInternalChangeRequestVotes',
      'repairInternalChangeRequestResolution',
      'supportAmendment',
      'updateSupportVote',
      'deleteSupportVote',
      'deletePath',
      'deletePathSegment',
      'updateSupportConfirmation',
      'deleteGroupDecision',
      'updateProcessRun',
      'deleteProcessRun',
      'updateProcessBranch',
      'deleteProcessBranch',
      'updateProcessStepRun',
      'deleteProcessStepRun',
      'updateProcessTask',
      'deleteProcessTask',
      'initializeProcessPath',
      'resolveProcessVote',
      'completeProcessTaskWithEvent',
      'replanProcessBranchEvents',
      'updateCollaborator',
      'updateChangeRequest',
      'deleteChangeRequest',
    ] as const;

    for (const name of names) {
      await amendmentSharedMutators[name].fn(input as never);
    }

    expect(tx.operation.update).toHaveBeenCalled();
    expect(tx.operation.delete).toHaveBeenCalled();
    expect(tx.operation.insert).toHaveBeenCalled();
  });

  it('leaves the group document list unchanged until the server confirms creation', async () => {
    const tx = createTx();
    const ctx = { userID: 'user-1', email: 'creator@example.com' };
    const document = {
      id: 'doc-1',
      amendment_id: 'amendment-1',
      content: [],
      editing_mode: 'single',
    };
    const collaborator = {
      id: 'collaborator-1',
      document_id: document.id,
      user_id: ctx.userID,
      role_id: null,
      status: 'active',
      visibility: 'group',
    };

    await amendmentSharedMutators.createFull.fn({
      tx: tx as never,
      ctx,
      args: {
        group_document: true,
        amendment: {
          ...args.amendment,
          group_id: 'group-1',
          document_id: null,
          visibility: 'group',
        } as never,
        document,
        document_collaborator: collaborator,
      },
    });

    expect(tx.operation.insert).not.toHaveBeenCalled();
    expect(tx.operation.update).not.toHaveBeenCalled();
  });
});

describe('amendment support votes', () => {
  const userId = 'user-1';
  const amendmentId = 'amendment-1';
  const voteArgs = { id: 'request-vote', amendment_id: amendmentId };
  const older = { id: 'older', user_id: userId, vote: -1, created_at: 1 };
  const latest = { id: 'latest', user_id: userId, vote: 1, created_at: 2 };

  function supportTx(
    location: 'client' | 'server',
    votes: (typeof latest)[],
    counts?: { upvotes: number | null; downvotes: number | null }
  ) {
    return {
      location,
      run: vi.fn().mockResolvedValueOnce(votes).mockResolvedValueOnce(counts),
      mutate: {
        amendment: { update: vi.fn() },
        amendment_support_vote: { insert: vi.fn(), update: vi.fn(), delete: vi.fn() },
      },
    };
  }

  it('initializes missing cached counts on the first vote', async () => {
    const tx = supportTx('client', [], { upvotes: null, downvotes: null });
    const vote = { ...voteArgs, vote: -1 as const };

    await amendmentSharedMutators.setSupportVote.fn({
      tx: tx as never,
      ctx: { userID: userId, email: 'voter@example.com' },
      args: vote,
    });

    expect(tx.mutate.amendment_support_vote.insert).toHaveBeenCalledExactlyOnceWith({
      ...vote,
      user_id: userId,
      created_at: expect.any(Number),
    });
    expect(tx.mutate.amendment.update).toHaveBeenCalledExactlyOnceWith({
      id: amendmentId,
      upvotes: 0,
      downvotes: 1,
    });
  });

  it('changes the latest vote, removes older duplicates and moves the optimistic count', async () => {
    const tx = supportTx('client', [older, latest], { upvotes: 4, downvotes: 2 });

    await expect(
      applyAmendmentSupportVote(tx as never, userId, { ...voteArgs, vote: -1 })
    ).resolves.toBe(1);

    expect(tx.mutate.amendment_support_vote.delete).toHaveBeenCalledExactlyOnceWith({
      id: older.id,
    });
    expect(tx.mutate.amendment_support_vote.update).toHaveBeenCalledExactlyOnceWith({
      id: latest.id,
      vote: -1,
    });
    expect(tx.mutate.amendment_support_vote.insert).not.toHaveBeenCalled();
    expect(tx.mutate.amendment.update).toHaveBeenCalledExactlyOnceWith({
      id: amendmentId,
      upvotes: 3,
      downvotes: 3,
    });
  });

  it('keeps an unchanged vote without reading or updating the cached count', async () => {
    const tx = supportTx('client', [latest]);

    await applyAmendmentSupportVote(tx as never, userId, { ...voteArgs, vote: 1 });

    expect(tx.run).toHaveBeenCalledTimes(1);
    expect(tx.mutate.amendment_support_vote.update).not.toHaveBeenCalled();
    expect(tx.mutate.amendment.update).not.toHaveBeenCalled();
  });

  it.each(['client', 'server'] as const)(
    'withdraws duplicates when the %s has no cached count',
    async location => {
      const tx = supportTx(location, [latest, older]);

      await expect(
        applyAmendmentSupportVote(tx as never, userId, { ...voteArgs, vote: 0 })
      ).resolves.toBe(1);

      expect(tx.mutate.amendment_support_vote.delete.mock.calls).toEqual([
        [{ id: latest.id }],
        [{ id: older.id }],
      ]);
      expect(tx.mutate.amendment_support_vote.insert).not.toHaveBeenCalled();
      expect(tx.mutate.amendment.update).not.toHaveBeenCalled();
    }
  );
});
