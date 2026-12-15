import { beforeEach, describe, expect, it, vi } from 'vitest';

const { snapshotElectionElectorateMock, assertCurrentOnlineBallotEligibilityMock } = vi.hoisted(
  () => ({
    snapshotElectionElectorateMock: vi.fn(),
    assertCurrentOnlineBallotEligibilityMock: vi.fn(),
  })
);

vi.mock('../../ballot-eligibility', () => ({
  snapshotElectionElectorate: snapshotElectionElectorateMock,
  assertCurrentOnlineBallotEligibility: assertCurrentOnlineBallotEligibilityMock,
}));

const {
  updateElectionFn,
  createElectionFn,
  addCandidateFn,
  deleteCandidateFn,
  castIndicativeElectionVoteFn,
  castFinalElectionVoteFn,
  upsertOfflineTallyFn,
  eventTitleMock,
  fireNotificationMock,
  getConfirmedOfflineAttendeeCountMock,
  recomputeEventCountersMock,
  requireConfiguredRecentVotingPasswordVerificationMock,
  requireRecentVotingPasswordVerificationMock,
  eventAllowsOnlineVotingMock,
  isUserForcedOfflineForEventMock,
} = vi.hoisted(() => ({
  updateElectionFn: vi.fn(),
  createElectionFn: vi.fn(),
  addCandidateFn: vi.fn(),
  deleteCandidateFn: vi.fn(),
  castIndicativeElectionVoteFn: vi.fn(),
  castFinalElectionVoteFn: vi.fn(),
  upsertOfflineTallyFn: vi.fn(),
  eventTitleMock: vi.fn(),
  fireNotificationMock: vi.fn(),
  getConfirmedOfflineAttendeeCountMock: vi.fn(),
  recomputeEventCountersMock: vi.fn(),
  requireConfiguredRecentVotingPasswordVerificationMock: vi.fn(),
  requireRecentVotingPasswordVerificationMock: vi.fn(),
  eventAllowsOnlineVotingMock: vi.fn(),
  isUserForcedOfflineForEventMock: vi.fn(),
}));

vi.mock('../../mutators', () => ({
  mutators: {
    elections: {
      createElection: { fn: createElectionFn },
      addCandidate: { fn: addCandidateFn },
      deleteCandidate: { fn: deleteCandidateFn },
      updateElection: { fn: updateElectionFn },
      castIndicativeElectionVote: { fn: castIndicativeElectionVoteFn },
      castFinalElectionVote: { fn: castFinalElectionVoteFn },
      upsertOfflineTally: { fn: upsertOfflineTallyFn },
    },
  },
}));

vi.mock('../../server-helpers', () => ({
  eventTitle: eventTitleMock,
  isOwnedAppTutorialAgendaItem: vi.fn().mockResolvedValue(false),
  recomputeEventCounters: recomputeEventCountersMock,
  requireConfiguredRecentVotingPasswordVerification:
    requireConfiguredRecentVotingPasswordVerificationMock,
  requireRecentVotingPasswordVerification: requireRecentVotingPasswordVerificationMock,
  syncUserWithEventConversation: vi.fn(),
  userName: vi.fn(),
}));

vi.mock('../../server-notify', () => ({
  fireNotification: fireNotificationMock,
}));

vi.mock('../../offline-roster-helpers', () => ({
  eventAllowsOnlineVoting: eventAllowsOnlineVotingMock,
  getConfirmedOfflineAttendeeCount: getConfirmedOfflineAttendeeCountMock,
  isUserForcedOfflineForEvent: isUserForcedOfflineForEventMock,
}));

vi.mock('@/features/elections/logic/electionFlowLogging', () => ({
  logElectionFlowServer: vi.fn(),
}));

import { electionServerMutators } from '../server-mutators';

function createTx() {
  return {
    run: vi.fn(),
    mutate: {
      election: {
        update: vi.fn(),
      },
      indicative_elector_participation: {
        insert: vi.fn(),
      },
      indicative_candidate_selection: {
        insert: vi.fn(),
        delete: vi.fn(),
      },
    },
  };
}

function createCtx() {
  return {
    userID: 'user-1',
    email: 'user-1@example.com',
  };
}

beforeEach(() => {
  updateElectionFn.mockReset();
  createElectionFn.mockReset();
  addCandidateFn.mockReset();
  deleteCandidateFn.mockReset();
  castIndicativeElectionVoteFn.mockReset();
  castFinalElectionVoteFn.mockReset();
  upsertOfflineTallyFn.mockReset();
  eventTitleMock.mockReset();
  fireNotificationMock.mockReset();
  getConfirmedOfflineAttendeeCountMock.mockReset();
  getConfirmedOfflineAttendeeCountMock.mockResolvedValue(0);
  recomputeEventCountersMock.mockReset();
  requireConfiguredRecentVotingPasswordVerificationMock.mockReset();
  requireConfiguredRecentVotingPasswordVerificationMock.mockResolvedValue(undefined);
  requireRecentVotingPasswordVerificationMock.mockReset();
  requireRecentVotingPasswordVerificationMock.mockResolvedValue(undefined);
  eventAllowsOnlineVotingMock.mockReset();
  eventAllowsOnlineVotingMock.mockResolvedValue(true);
  isUserForcedOfflineForEventMock.mockReset();
  isUserForcedOfflineForEventMock.mockResolvedValue(false);
  snapshotElectionElectorateMock.mockReset();
  assertCurrentOnlineBallotEligibilityMock.mockReset();
});

describe('electionServerMutators.submitElectionVote indicative eligibility', () => {
  it('records an indicative vote by authenticated user without an elector snapshot', async () => {
    const tx = createTx();
    tx.run
      .mockResolvedValueOnce({
        id: 'election-1',
        agenda_item_id: 'agenda-1',
        status: 'indicative',
        max_votes: 1,
        ballot_visibility: 'named',
        electorate_snapshotted_at: null,
      })
      .mockResolvedValueOnce([{ id: 'candidate-1' }])
      .mockResolvedValueOnce(null);

    await electionServerMutators.submitElectionVote.fn({
      tx: tx as never,
      ctx: createCtx(),
      args: {
        election_id: 'election-1',
        phase: 'indicative',
        candidate_ids: ['candidate-1'],
        idempotency_id: '00000000-0000-4000-8000-000000000001',
      },
    });

    expect(assertCurrentOnlineBallotEligibilityMock).toHaveBeenCalledWith(tx, 'agenda-1', 'user-1');
    expect(tx.mutate.indicative_elector_participation.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        election_id: 'election-1',
        user_id: 'user-1',
        elector_id: null,
      })
    );
  });
});

describe('electionServerMutators candidacy PIN verification', () => {
  const candidateArgs = {
    id: 'candidate-1',
    election_id: 'election-1',
    user_id: 'user-1',
    name: 'Ada',
    description: null,
    image_url: null,
    status: 'nominated',
    order_index: 1,
  };

  it('requires recent PIN verification before adding self-candidacy', async () => {
    const tx = createTx();
    tx.run.mockResolvedValueOnce({ id: 'election-1', agenda_item_id: null });

    await electionServerMutators.addCandidate.fn({
      tx: tx as never,
      ctx: createCtx(),
      args: candidateArgs,
    });

    expect(requireConfiguredRecentVotingPasswordVerificationMock).toHaveBeenCalledWith(
      tx,
      'user-1'
    );
    expect(addCandidateFn).toHaveBeenCalledWith({
      tx,
      ctx: createCtx(),
      args: candidateArgs,
    });
  });

  it('does not add self-candidacy when PIN verification fails', async () => {
    const tx = createTx();
    requireConfiguredRecentVotingPasswordVerificationMock.mockRejectedValueOnce(
      new Error('Please verify your voting PIN before changing your candidacy.')
    );

    await expect(
      electionServerMutators.addCandidate.fn({
        tx: tx as never,
        ctx: createCtx(),
        args: candidateArgs,
      })
    ).rejects.toThrow('Please verify your voting PIN before changing your candidacy.');

    expect(addCandidateFn).not.toHaveBeenCalled();
  });

  it('requires recent PIN verification before withdrawing self-candidacy', async () => {
    const tx = createTx();
    tx.run.mockResolvedValueOnce({ id: 'candidate-1', user_id: 'user-1' });

    await electionServerMutators.deleteCandidate.fn({
      tx: tx as never,
      ctx: createCtx(),
      args: { id: 'candidate-1' },
    });

    expect(requireConfiguredRecentVotingPasswordVerificationMock).toHaveBeenCalledWith(
      tx,
      'user-1'
    );
    expect(deleteCandidateFn).toHaveBeenCalledWith({
      tx,
      ctx: createCtx(),
      args: { id: 'candidate-1' },
    });
  });

  it('lets managers remove another user candidate without candidate PIN verification', async () => {
    const tx = createTx();
    tx.run.mockResolvedValueOnce({ id: 'candidate-1', user_id: 'user-2' });

    await electionServerMutators.deleteCandidate.fn({
      tx: tx as never,
      ctx: createCtx(),
      args: { id: 'candidate-1' },
    });

    expect(requireConfiguredRecentVotingPasswordVerificationMock).not.toHaveBeenCalled();
    expect(deleteCandidateFn).toHaveBeenCalledWith({
      tx,
      ctx: createCtx(),
      args: { id: 'candidate-1' },
    });
  });
});

function createOfflineTallyTx({
  maxVotes = 4,
  existingTallies = [],
}: {
  maxVotes?: number;
  existingTallies?: {
    phase: 'indicative' | 'final';
    candidate_id: string;
    count: number;
  }[];
} = {}) {
  const tx = createTx();

  tx.run
    .mockResolvedValueOnce({
      id: 'election-1',
      agenda_item_id: 'agenda-1',
    })
    .mockResolvedValueOnce({
      id: 'election-1',
      max_votes: maxVotes,
      offline_electorate_size: 3,
    })
    .mockResolvedValueOnce({
      id: 'agenda-1',
      event_id: 'event-1',
    })
    .mockResolvedValueOnce(existingTallies);

  return tx;
}

describe('electionServerMutators.updateElection notifications', () => {
  it('sends a group office election result to group history and members with access', async () => {
    const tx = createTx();
    const role = { id: 'group-role', scope: 'group', group_id: 'group-1' };
    tx.run
      .mockResolvedValueOnce({
        id: 'group-election',
        role_id: role.id,
        role,
        title: 'Board election',
        status: 'final',
        visibility: 'private',
      })
      .mockResolvedValueOnce({
        id: 'group-election',
        role,
        candidates: [],
        final_selections: [],
        offline_tallies: [],
      })
      .mockResolvedValueOnce({
        id: 'group-1',
        owner_id: 'user-1',
        memberships: [{ user_id: 'reader' }, { user_id: 'hidden' }],
      })
      .mockResolvedValueOnce({ id: 'group-election' })
      .mockResolvedValueOnce(undefined);

    await electionServerMutators.updateElection.fn({
      tx: tx as never,
      ctx: createCtx(),
      args: { id: 'group-election', status: 'closed' },
    });

    expect(fireNotificationMock.mock.calls).toEqual([
      [
        'notifyGroupElectionResult',
        expect.objectContaining({
          groupId: 'group-1',
          privateBallot: true,
          outcome: 'no_winner',
        }),
      ],
      ['notifyGroupElectionResult', expect.objectContaining({ recipientUserId: 'reader' })],
    ]);
  });

  it('notifies a nominated group candidate with access to the election', async () => {
    const tx = createTx();
    tx.run
      .mockResolvedValueOnce({
        id: 'group-election',
        title: 'Board election',
        role: { group_id: 'group-1' },
      })
      .mockResolvedValueOnce({ id: 'group-election' });

    await electionServerMutators.addCandidate.fn({
      tx: tx as never,
      ctx: createCtx(),
      args: {
        id: 'candidate',
        user_id: 'nominee',
        election_id: 'group-election',
        name: 'Nominee',
        description: '',
        status: 'pending',
        order_index: 0,
        image_url: null,
      },
    });

    expect(fireNotificationMock).toHaveBeenCalledExactlyOnceWith('notifyGroupCandidateNominated', {
      senderId: 'user-1',
      groupId: 'group-1',
      recipientUserId: 'nominee',
      electionTitle: 'Board election',
    });
  });

  it.each(['final', 'final'])(
    'notifies event participants when the final vote starts with status %s',
    async status => {
      const tx = createTx();
      eventTitleMock.mockResolvedValueOnce('Event One');
      tx.run
        .mockResolvedValueOnce({
          id: 'election-1',
          status: 'indicative',
          agenda_item_id: 'agenda-1',
          title: 'Election One',
        })
        .mockResolvedValueOnce({
          id: 'agenda-1',
          event_id: 'event-1',
        });

      await electionServerMutators.updateElection.fn({
        tx: tx as never,
        ctx: createCtx(),
        args: {
          id: 'election-1',
          status,
        },
      });

      expect(fireNotificationMock).toHaveBeenCalledWith('notifyElectionStarted', {
        senderId: 'user-1',
        eventId: 'event-1',
        eventTitle: 'Event One',
        electionTitle: 'Election One',
      });
    }
  );

  it('notifies event participants when the final vote closes', async () => {
    const tx = createTx();
    eventTitleMock.mockResolvedValueOnce('Event One');
    tx.run
      .mockResolvedValueOnce({
        id: 'election-1',
        status: 'final',
        agenda_item_id: 'agenda-1',
        title: 'Election One',
        visibility: 'public',
      })
      .mockResolvedValueOnce({
        id: 'agenda-1',
        event_id: 'event-1',
      })
      .mockResolvedValueOnce({
        id: 'election-1',
        role: { id: 'role-1', scope: 'group' },
        candidates: [{ id: 'candidate-1', user_id: 'candidate-user-1', name: 'Elected Person' }],
        final_selections: [{ candidate_id: 'candidate-1' }],
        offline_tallies: [],
      })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: 'agenda-1',
        event_id: 'event-1',
      });

    await electionServerMutators.updateElection.fn({
      tx: tx as never,
      ctx: createCtx(),
      args: {
        id: 'election-1',
        status: 'closed',
      },
    });

    expect(fireNotificationMock).toHaveBeenCalledExactlyOnceWith('notifyElectionResult', {
      senderId: 'user-1',
      eventId: 'event-1',
      agendaItemId: 'agenda-1',
      electionTitle: 'Election One',
      outcome: 'applied',
      privateBallot: false,
      recipientUserIds: [],
      winnerNames: ['Elected Person'],
    });
  });

  it.each([
    { votes: ['a', 'b'], outcome: 'applied', winnerNames: ['Alice', 'Bob'] },
    { votes: [], outcome: 'no_winner', winnerNames: [] },
  ])(
    'announces a multi-seat result with outcome $outcome',
    async ({ votes, outcome, winnerNames }) => {
      const tx = createTx();
      tx.run
        .mockResolvedValueOnce({
          id: 'election-1',
          status: 'final',
          agenda_item_id: 'agenda-1',
          title: 'Election One',
          visibility: 'public',
        })
        .mockResolvedValueOnce({ id: 'agenda-1', event_id: 'event-1' })
        .mockResolvedValueOnce({
          id: 'election-1',
          role: null,
          candidates: [
            { id: 'a', name: 'Alice', order_index: 1, status: 'nominated' },
            { id: 'b', name: 'Bob', order_index: 2, status: 'nominated' },
          ],
          final_selections: votes.map(candidate_id => ({ candidate_id })),
          offline_tallies: [],
          seat_count: 2,
        })
        .mockResolvedValueOnce({ id: 'agenda-1', event_id: 'event-1' });

      await electionServerMutators.updateElection.fn({
        tx: tx as never,
        ctx: createCtx(),
        args: { id: 'election-1', status: 'closed' },
      });

      expect(fireNotificationMock).toHaveBeenCalledExactlyOnceWith(
        'notifyElectionResult',
        expect.objectContaining({ outcome, winnerNames })
      );
    }
  );

  it('announces the runoff instead of reporting elected candidates', async () => {
    const tx = createTx();
    eventTitleMock.mockResolvedValueOnce('Event One');
    tx.run
      .mockResolvedValueOnce({
        id: 'election-1',
        status: 'final',
        agenda_item_id: 'agenda-1',
        title: 'Election One',
        visibility: 'public',
      })
      .mockResolvedValueOnce({
        id: 'agenda-1',
        event_id: 'event-1',
      })
      .mockResolvedValueOnce({
        id: 'election-1',
        role: { id: 'role-1', scope: 'event', event_id: 'event-1' },
        candidates: [
          { id: 'candidate-1', user_id: 'candidate-user-1', order_index: 1, status: 'nominated' },
          { id: 'candidate-2', user_id: 'candidate-user-2', order_index: 2, status: 'nominated' },
        ],
        final_selections: [{ candidate_id: 'candidate-1' }, { candidate_id: 'candidate-2' }],
        offline_tallies: [],
        description: null,
        election_mode: null,
        seat_count: 1,
        max_votes: 1,
        majority_type: 'simple',
      })
      .mockResolvedValueOnce({
        id: 'agenda-1',
        event_id: 'event-1',
      });

    await electionServerMutators.updateElection.fn({
      tx: tx as never,
      ctx: createCtx(),
      args: {
        id: 'election-1',
        status: 'closed',
      },
    });

    expect(fireNotificationMock).toHaveBeenCalledExactlyOnceWith('notifyElectionResult', {
      senderId: 'user-1',
      eventId: 'event-1',
      agendaItemId: 'agenda-1',
      electionTitle: 'Election One',
      outcome: 'runoff_required',
      privateBallot: false,
      recipientUserIds: [],
      winnerNames: [],
    });
    expect(tx.mutate.election.update).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'election-1',
        status: 'runoff_required',
      })
    );
  });

  it.each([
    { oldStatus: 'final', nextStatus: 'final' },
    { oldStatus: 'closed', nextStatus: 'closed' },
  ])('does not duplicate notifications for repeated $nextStatus updates', async testCase => {
    const tx = createTx();
    tx.run
      .mockResolvedValueOnce({
        id: 'election-1',
        status: testCase.oldStatus,
        agenda_item_id: 'agenda-1',
        title: 'Election One',
      })
      .mockResolvedValueOnce({
        id: 'agenda-1',
        event_id: 'event-1',
      });

    await electionServerMutators.updateElection.fn({
      tx: tx as never,
      ctx: createCtx(),
      args: {
        id: 'election-1',
        status: testCase.nextStatus,
      },
    });

    expect(fireNotificationMock).not.toHaveBeenCalledWith(
      'notifyElectionStarted',
      expect.anything()
    );
    expect(fireNotificationMock).not.toHaveBeenCalledWith('notifyElectionEnded', expect.anything());
  });
});

describe('electionServerMutators.upsertOfflineTally caps', () => {
  it('rejects a candidate tally above the confirmed offline participant count', async () => {
    const tx = createOfflineTallyTx();
    getConfirmedOfflineAttendeeCountMock.mockResolvedValueOnce(3);

    await expect(
      electionServerMutators.upsertOfflineTally.fn({
        tx: tx as never,
        ctx: createCtx(),
        args: {
          election_id: 'election-1',
          phase: 'indicative',
          candidate_id: 'candidate-1',
          count: 4,
        },
      })
    ).rejects.toThrow('Each candidate can receive at most 3 offline selections.');

    expect(upsertOfflineTallyFn).not.toHaveBeenCalled();
  });

  it('allows a candidate tally at the participant cap when the total cap allows it', async () => {
    const tx = createOfflineTallyTx();
    getConfirmedOfflineAttendeeCountMock.mockResolvedValueOnce(3);

    await electionServerMutators.upsertOfflineTally.fn({
      tx: tx as never,
      ctx: createCtx(),
      args: {
        election_id: 'election-1',
        phase: 'indicative',
        candidate_id: 'candidate-1',
        count: 3,
      },
    });

    expect(upsertOfflineTallyFn).toHaveBeenCalledWith({
      tx,
      ctx: createCtx(),
      args: {
        election_id: 'election-1',
        phase: 'indicative',
        candidate_id: 'candidate-1',
        count: 3,
      },
    });
  });

  it('keeps rejecting election offline tallies above the total offline vote cap', async () => {
    const tx = createOfflineTallyTx({
      existingTallies: [
        { phase: 'indicative', candidate_id: 'candidate-2', count: 3 },
        { phase: 'indicative', candidate_id: 'candidate-3', count: 3 },
        { phase: 'indicative', candidate_id: 'candidate-4', count: 3 },
        { phase: 'indicative', candidate_id: 'candidate-5', count: 1 },
      ],
    });
    getConfirmedOfflineAttendeeCountMock.mockResolvedValueOnce(3);

    await expect(
      electionServerMutators.upsertOfflineTally.fn({
        tx: tx as never,
        ctx: createCtx(),
        args: {
          election_id: 'election-1',
          phase: 'indicative',
          candidate_id: 'candidate-1',
          count: 3,
        },
      })
    ).rejects.toThrow('Offline election totals exceed the current cap of 12 votes');

    expect(upsertOfflineTallyFn).not.toHaveBeenCalled();
  });
});
