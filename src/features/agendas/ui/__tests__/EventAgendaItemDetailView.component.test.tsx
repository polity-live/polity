/* @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { EventAgendaItemDetailView } from '../EventAgendaItemDetailView';

function requireDefined<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('Expected captured mock value');
  return value;
}

const agendaElectionSectionMock = vi.hoisted(() =>
  vi.fn((props: { delegateTargetEventId?: string | null }) => (
    <div
      data-testid="agenda-election-section"
      data-delegate-target-event-id={props.delegateTargetEventId ?? ''}
    />
  ))
);
const agendaActionBarMock = vi.hoisted(() =>
  vi.fn((props: Record<string, unknown>) => {
    void props;
    return <div data-testid="agenda-action-bar" />;
  })
);
const agendaSpeakerListSectionMock = vi.hoisted(() =>
  vi.fn((_props: Record<string, unknown>) => <div data-testid="agenda-speaker-list-section" />)
);
const agendaVoteSectionMock = vi.hoisted(() =>
  vi.fn((_props: Record<string, unknown>) => <div data-testid="agenda-vote-section" />)
);
const offlineTallyDialogMock = vi.hoisted(() =>
  vi.fn((_props: Record<string, unknown>) => <div data-testid="offline-tally-dialog" />)
);
const namedBallotResultsDialogMock = vi.hoisted(() =>
  vi.fn((_props: Record<string, unknown>) => <div data-testid="named-ballot-results-dialog" />)
);
const agendaActiveItemHeaderMock = vi.hoisted(() =>
  vi.fn((_props: Record<string, unknown>) => <div data-testid="agenda-active-item-header" />)
);
const voteCastDialogMock = vi.hoisted(() =>
  vi.fn((props: Record<string, unknown>) => (
    <div data-testid="vote-cast-dialog">{props.documentPreviewContent as ReactNode}</div>
  ))
);
const changeRequestCardsListMock = vi.hoisted(() =>
  vi.fn((props: Record<string, unknown>) => {
    const items = (props.items as { id?: string }[] | undefined) ?? [];
    return (
      <div
        data-testid="change-request-cards-list"
        data-item-ids={items.map(item => item.id ?? '').join('|')}
      >
        {props.sequenceInterstitial as ReactNode}
      </div>
    );
  })
);
const amendmentBranchSelectorSectionMock = vi.hoisted(() =>
  vi.fn((props: Record<string, unknown>) => (
    <div
      data-testid="amendment-branch-selector-section"
      data-selected-branch-id={(props.selectedBranchId as string | null | undefined) ?? ''}
    />
  ))
);
const agendaItemContextCardMock = vi.hoisted(() =>
  vi.fn((props: Record<string, unknown>) => (
    <div
      data-testid="agenda-item-context-card"
      data-presentation={(props.presentation as string | undefined) ?? ''}
    />
  ))
);
const editElectionVoteDialogMock = vi.hoisted(() =>
  vi.fn((_props: Record<string, unknown>) => <div data-testid="edit-election-vote-dialog" />)
);

vi.mock('@tanstack/react-router', () => ({
  Link: ({
    children,
    to,
    params,
    ...props
  }: {
    children: ReactNode;
    to?: string;
    params?: Record<string, string>;
    [key: string]: unknown;
  }) => {
    const href = to && params?.id ? to.replace('$id', params.id) : to;

    return (
      <a href={href} {...props}>
        {children}
      </a>
    );
  },
}));

vi.mock('@/features/shared/hooks/use-translation', () => ({
  translate: (_key: string, fallback?: string) => fallback ?? _key,
  useTranslation: () => ({
    t: (_key: string, fallback?: string) => fallback ?? _key,
    i18n: { language: 'en' },
  }),
}));

vi.mock('../AgendaItemContextCard', () => ({
  AgendaItemContextCard: agendaItemContextCardMock,
}));

vi.mock('../AgendaSpeakerListSection', () => ({
  AgendaSpeakerListSection: agendaSpeakerListSectionMock,
}));

vi.mock('../AgendaVoteSection', () => ({
  AgendaVoteSection: agendaVoteSectionMock,
}));

vi.mock('../AgendaElectionSection', () => ({
  AgendaElectionSection: agendaElectionSectionMock,
  isAutoAssignedRoleElection: () => false,
}));

vi.mock('../OfflineTallyDialog', () => ({
  OfflineTallyDialog: offlineTallyDialogMock,
}));

vi.mock('../AgendaActionBar', () => ({
  AgendaActionBar: agendaActionBarMock,
}));

vi.mock('../EditElectionVoteDialog', () => ({
  EditElectionVoteDialog: editElectionVoteDialogMock,
}));

vi.mock('@/features/vote-cast/ui/VoteCastDialog', () => ({
  VoteCastDialog: voteCastDialogMock,
}));

vi.mock('@/features/elections/ui/CandidacyPasswordDialog', () => ({
  CandidacyPasswordDialog: () => <div data-testid="candidacy-password-dialog" />,
}));

vi.mock('../ChangeRequestCardsList', () => ({
  ChangeRequestCardsList: changeRequestCardsListMock,
}));

vi.mock('@/features/amendments/ui/AmendmentBranchSelectorSection', () => ({
  AmendmentBranchSelectorSection: amendmentBranchSelectorSectionMock,
}));

vi.mock('../MergeVariantComparisonPanel', () => ({
  MergeVariantComparisonPanel: () => <div data-testid="merge-variant-comparison-panel" />,
}));

vi.mock('../AccreditationSection', () => ({
  AccreditationSection: () => <div data-testid="accreditation-section" />,
}));

vi.mock('@/features/search/ui/EventSearchCard', () => ({
  EventSearchCard: () => <div data-testid="event-search-card" />,
}));

vi.mock('../NamedBallotResultsDialog', () => ({
  NamedBallotResultsDialog: namedBallotResultsDialogMock,
}));

vi.mock('../AgendaActiveItemHeader', () => ({
  AgendaActiveItemHeader: agendaActiveItemHeaderMock,
}));

vi.mock('../../logic/offlineTallyToolbar', () => ({
  getOfflineTallyDialogTitle: () => 'Offline tally',
  getOfflineTallyTooltip: () => 'Offline tally',
}));

vi.mock('@/zero/shared', () => ({
  isNamedBallot: (visibility: unknown) => visibility === 'named',
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function buildProps() {
  const noop = vi.fn();

  return {
    eventId: 'event-1',
    agendaItemId: 'agenda-item-1',
    t: (_key: string, fallback?: string) => fallback ?? _key,
    navigate: noop,
    updateSpeaker: noop,
    agendaItem: {
      id: 'agenda-item-1',
      title: 'Election: EventChair',
      description: '',
      type: 'election',
      status: 'pending',
      duration: 0,
      scheduled_time: null,
      start_time: null,
      end_time: null,
      activated_at: null,
      completed_at: null,
      amendment_id: null,
      amendment: null,
    },
    event: {
      id: 'event-1',
      title: 'TestEvent',
      status: 'active',
    },
    user: { id: 'user-1' },
    isLoading: false,
    votingLoading: null,
    addingSpeaker: false,
    election: {
      id: 'election-1',
      title: 'Election for EventChair',
      status: 'pending',
      election_mode: null,
      seat_count: null,
      max_votes: 1,
      closing_end_time: null,
      ballot_visibility: 'anonymous',
      offline_tallies: [],
    },
    candidates: [],
    vote: null,
    choices: [],
    userElector: null,
    userVoter: null,
    estimatedStartTime: null,
    forwardingContext: null,
    handleDelete: noop,
    handleAddToSpeakerList: noop,
    delegateAssignmentMeta: { targetEventId: 'target-event' },
    delegateTargetEvent: null,
    can: noop,
    canVote: noop,
    canBeCandidate: noop,
    canManageAgenda: false,
    canManageVotes: false,
    canJoinSpeakerList: false,
    canManageOfflineTallies: false,
    hasVotingRight: false,
    hasCandidateRight: false,
    rosterEvent: null,
    attendanceMode: 'online',
    disableVoteButton: false,
    allowsOfflineTallies: false,
    confirmedOfflineParticipantCount: 0,
    agendaNav: {
      hasPreviousItem: false,
      hasNextItem: false,
      hasStartableItem: false,
      canMoveToNextItem: false,
      isCurrentItemCompleted: false,
      moveToPreviousItem: noop,
      moveToNextItem: noop,
      completeCurrentItem: noop,
      isLoading: false,
    },
    verifyVotingPassword: noop,
    upsertElectionOfflineTally: noop,
    upsertVoteOfflineTally: noop,
    passwordError: null,
    setPasswordError: noop,
    isPasswordVerifying: false,
    setIsPasswordVerifying: noop,
    offlineTallyDialogOpen: false,
    setOfflineTallyDialogOpen: noop,
    offlineTallyPasswordError: null,
    setOfflineTallyPasswordError: noop,
    offlineTallySubmitError: null,
    setOfflineTallySubmitError: noop,
    isOfflineTallySubmitting: false,
    setIsOfflineTallySubmitting: noop,
    namedResultsTarget: null,
    setNamedResultsTarget: noop,
    effectiveVotingPhase: null,
    crTimeline: [],
    currentCRItem: null,
    completedItems: [],
    progress: 0,
    isTimelineComplete: false,
    allCRsProcessed: false,
    hasUserVotedOnCR: false,
    getUserSelectedChoiceIds: noop,
    startIndicativePhase: noop,
    startFinalPhase: noop,
    closeVoting: noop,
    castCRVote: noop,
    actionBarHook: {
      speakerLoading: false,
      handleLeaveSpeakerList: noop,
      isUserCandidate: false,
      candidateLoading: false,
      handleBecomeCandidate: noop,
      handleWithdrawCandidacy: noop,
      canManageAgenda: false,
      hasVotingRight: false,
      hasCandidateRight: false,
      isUserInSpeakerList: false,
      canJoinSpeakerList: false,
      handleJoinSpeakerList: noop,
      handleStartVote: noop,
      handleVoteClick: noop,
      handleEditClick: noop,
      candidacyDialogProps: {},
      voteDialogOpen: false,
      setVoteDialogOpen: noop,
      voteCasting: {
        phase: null,
        castAmendmentVote: noop,
        castElectionVote: noop,
        isLoading: false,
      },
      editDialogOpen: false,
      setEditDialogOpen: noop,
    },
    setMarkingSpeakerComplete: noop,
    selectedCRToolbarItemId: null,
    setSelectedCRToolbarItemId: noop,
    mockCRItems: [],
    documentContent: undefined,
    amendmentDiscussions: [],
    crDiffMap: {},
    hasAmendmentCRs: false,
    crDisplayItemsBase: [],
    isCRVotingActive: false,
    timelineHasClosingVote: false,
    synthesizedClosingVoteItem: null,
    crDisplayItems: [],
    effectiveClosingVoteItem: null,
    isVoteInCRList: false,
    nonFinalCRItems: [],
    fallbackSelectedCRItemId: null,
    selectedCRToolbarItem: null,
    currentCRSequenceItemId: null,
    nextStartableSequenceItem: null,
    isCRToolbarActive: false,
    selectedCRPhase: null,
    isSelectedClosingVote: false,
    hasUserVotedOnSelectedCR: false,
    selectedCRToolbarIndex: -1,
    hasPreviousChangeRequest: false,
    hasNextChangeRequest: false,
    handlePreviousChangeRequest: noop,
    handleNextChangeRequest: noop,
    handleJumpToNextStartableSequenceItem: noop,
    handleStartSequenceFinalVote: noop,
    handleToolbarStartVote: noop,
    handleToolbarStartFinalVote: noop,
    handleToolbarCloseVote: noop,
    handleCastCRVoteFromDialog: noop,
    selectedCRTitle: '',
    selectedCRChoices: [],
    selectedCRDialogPhase: null,
    agendaForwardingPreview: null,
    voteDialogForwardingPreview: null,
    mergeVariantCandidates: [],
    detailGroupTypeById: {},
    detailDerivedActiveStepRun: null,
    detailResolvedActiveBranchId: null,
    detailFirstUnresolvedStepId: null,
    detailPathVisualizationData: null,
    toolbarVotingPhase: null,
    toolbarAgendaItem: null,
    toolbarAgendaItemIndex: -1,
    toolbarAgendaItemTopNumber: null,
    detailRuntimeStatus: 'pending',
    handleToolbarStartItem: noop,
    startVoteTooltip: undefined,
    startFinalVoteTooltip: undefined,
    closeVoteTooltip: undefined,
    castIndicativeVoteTooltip: undefined,
    castFinalVoteTooltip: undefined,
    handleMarkSpeakerCompleted: noop,
    speakerListData: [],
    isUserInSpeakerList: false,
    activeRosterParticipants: [],
    isDelegateAssembly: false,
    participantsWithProvenance: [],
    eligibleParticipantsForNamedResults: [],
    confirmedOfflineParticipants: [],
    indicativeSelections: [],
    finalSelections: [],
    userHasElectionVoted: false,
    userSelectedCandidateIds: [],
    offlineTallyPhaseSource: null,
    offlineTallyPhase: null,
    indicativeDecisions: [],
    finalDecisions: [],
    userHasVoteVoted: false,
    userSelectedChoiceIds: [],
    namedElectionResults: null,
    namedVoteResults: null,
    namedResultsDialogConfig: null,
    offlineTallyEntity: null,
    offlineTallyActionMode: null,
    showOfflineTallyButton: false,
    handleOfflineTallyDialogOpenChange: noop,
    handleOpenOfflineTallyDialog: noop,
    handleSubmitOfflineTally: noop,
  };
}

describe('EventAgendaItemDetailView', () => {
  it.each([
    ['discussion', 'leadRoleModerator'],
    ['speech', 'leadRolePresenter'],
  ])('shows the assigned person in the header for a %s', (type, role) => {
    const props = buildProps();
    const agendaItem = {
      ...props.agendaItem,
      type,
      lead_user: { first_name: 'Ada', last_name: 'Lovelace', avatar: '/ada.png' },
      creator: { handle: 'creator' },
    };
    const { rerender } = render(<EventAgendaItemDetailView {...props} agendaItem={agendaItem} />);

    expect(agendaActiveItemHeaderMock.mock.calls.at(-1)?.[0].person).toEqual({
      name: 'Ada Lovelace',
      avatar: '/ada.png',
      roleKey: `features.events.agenda.${role}`,
    });

    rerender(
      <EventAgendaItemDetailView {...props} agendaItem={{ ...agendaItem, lead_user: undefined }} />
    );
    expect(agendaActiveItemHeaderMock.mock.calls.at(-1)?.[0].person).toBeUndefined();
  });

  it('shows calculated and actual agenda times without forwarding a voting start', () => {
    const props = buildProps();
    const start = Date.parse('2026-12-19T13:06:00+01:00');
    const end = Date.parse('2026-12-19T13:36:00+01:00');
    const actualStart = start + 5 * 60_000;
    const actualEnd = end + 10 * 60_000;
    const votingEnd = end + 15 * 60_000;
    const agendaItem = {
      ...props.agendaItem,
      status: 'pending',
      duration: null,
      activated_at: 0,
      start_time: 0,
      completed_at: 0,
      end_time: 0,
    };
    const viewProps = {
      ...props,
      agendaItem,
      estimatedStartTime: new Date(start),
      estimatedEndTime: new Date(end),
      election: { ...props.election, closing_end_time: 0 },
      vote: { id: 'vote-1', status: 'pending', closing_end_time: votingEnd },
    };
    const getHeaderTiming = () =>
      requireDefined(agendaActiveItemHeaderMock.mock.calls.at(-1)?.[0]).timing;
    const { rerender } = render(<EventAgendaItemDetailView {...viewProps} />);

    expect(getHeaderTiming()).toStrictEqual({
      startAt: start,
      endAt: end,
      votingEndAt: votingEnd,
      durationMinutes: null,
      startIsEstimated: true,
      endIsEstimated: true,
    });

    rerender(
      <EventAgendaItemDetailView
        {...viewProps}
        agendaItem={{ ...agendaItem, status: 'in-progress', activated_at: actualStart }}
      />
    );
    expect(getHeaderTiming()).toMatchObject({
      startAt: actualStart,
      endAt: actualStart + 30 * 60_000,
      startIsEstimated: false,
      endIsEstimated: true,
    });

    rerender(
      <EventAgendaItemDetailView
        {...viewProps}
        agendaItem={{
          ...agendaItem,
          status: 'completed',
          start_time: actualStart,
          end_time: actualEnd,
        }}
      />
    );
    expect(getHeaderTiming()).toMatchObject({
      startAt: actualStart,
      endAt: actualEnd,
      startIsEstimated: false,
      endIsEstimated: false,
    });

    rerender(
      <EventAgendaItemDetailView
        {...props}
        agendaItem={{ ...agendaItem, scheduled_time: 'invalid' }}
      />
    );
    expect(getHeaderTiming()).toMatchObject({ startAt: undefined, endAt: undefined });
  });

  it('localizes all tutorial election display fields without changing normal elections', () => {
    const props = buildProps();
    const tutorialProps = {
      ...props,
      language: 'en',
      event: { ...props.event, tutorial_run_id: 'tutorial-run-1' },
      agendaItem: {
        ...props.agendaItem,
        title: 'Wahl zum Kreisvorsitzenden',
        description: 'Die Initiative wählt eine Person für den Kreisvorsitz.',
      },
      election: {
        ...props.election,
        title: 'Kreisvorsitzende:r',
        description: 'Wahl zum Kreisvorsitz innerhalb der Initiative Klimafitte Euckenstraße.',
      },
    };

    const { rerender } = render(<EventAgendaItemDetailView {...tutorialProps} />);

    expect(agendaItemContextCardMock.mock.calls[0]?.[0].agendaItem).toMatchObject({
      title: 'Election of the District Chair',
      description: 'The initiative elects a person as district chair.',
    });
    expect(agendaElectionSectionMock.mock.calls[0]?.[0]).toMatchObject({
      roleName: 'District Chair',
    });
    expect(editElectionVoteDialogMock.mock.calls[0]?.[0]).toMatchObject({
      agendaItemTitle: 'Election of the District Chair',
      agendaItemDescription: 'The initiative elects a person as district chair.',
      election: expect.objectContaining({
        title: 'District Chair',
        description:
          'Election of the district chair within the Climate-Friendly Euckenstraße initiative.',
      }),
    });

    vi.clearAllMocks();
    rerender(<EventAgendaItemDetailView {...tutorialProps} language="de" />);
    expect(agendaItemContextCardMock.mock.calls[0]?.[0].agendaItem).toMatchObject({
      title: 'Wahl zum Kreisvorsitzenden',
      description: 'Die Initiative wählt eine Person für den Kreisvorsitz.',
    });
    expect(agendaElectionSectionMock.mock.calls[0]?.[0]).toMatchObject({
      roleName: 'Kreisvorsitzende:r',
    });

    cleanup();
    vi.clearAllMocks();
    render(<EventAgendaItemDetailView {...tutorialProps} event={props.event} language="en" />);

    expect(agendaItemContextCardMock.mock.calls[0]?.[0].agendaItem).toMatchObject({
      title: 'Wahl zum Kreisvorsitzenden',
      description: 'Die Initiative wählt eine Person für den Kreisvorsitz.',
    });
    expect(agendaElectionSectionMock.mock.calls[0]?.[0]).toMatchObject({
      roleName: 'Kreisvorsitzende:r',
    });
  });

  it('localizes prepared tutorial change requests and updates them on language changes', () => {
    const props = buildProps();
    const tutorialProps = {
      ...props,
      language: 'en',
      event: { ...props.event, tutorial_run_id: 'tutorial-run-1' },
      agendaItem: {
        ...props.agendaItem,
        type: 'amendment',
        amendment_id: 'tutorial-amendment',
        amendment: {
          id: 'tutorial-amendment',
          title: 'Klimafitte Euckenstraße: geschützter Radweg und Baumreihe',
          tutorial_run_id: 'tutorial-run-1',
          change_requests: [],
          discussions: [],
        },
      },
      election: null,
    };

    const { rerender } = render(<EventAgendaItemDetailView {...tutorialProps} />);

    expect(screen.getByText('Plan Climate-Resilient Tree Locations')).toBeTruthy();
    expect(screen.getByText('Set Time Limits for Loading Zones')).toBeTruthy();

    rerender(<EventAgendaItemDetailView {...tutorialProps} language="de" />);

    expect(screen.getByText('Baumstandorte klimaresilient planen')).toBeTruthy();
    expect(screen.getByText('Lieferzonen zeitlich sichern')).toBeTruthy();
  });

  it('renders deduplicated details and speaker-list tabs below the shared header', () => {
    render(<EventAgendaItemDetailView {...buildProps()} />);

    const detailsTab = screen.getByRole('tab', { name: 'Details' });
    const speakersTab = screen.getByRole('tab', { name: 'Speaker list' });
    expect(detailsTab.getAttribute('data-state')).toBe('active');
    expect(screen.getByTestId('agenda-item-context-card').dataset.presentation).toBe('embedded');

    fireEvent.mouseDown(speakersTab, { button: 0 });
    expect(speakersTab.getAttribute('data-state')).toBe('active');
    expect(screen.getByTestId('agenda-speaker-list-section')).toBeTruthy();
  });

  it('uses delegate assignment metadata as election target fallback', () => {
    render(<EventAgendaItemDetailView {...buildProps()} />);

    expect(
      screen.getByTestId('agenda-election-section').getAttribute('data-delegate-target-event-id')
    ).toBe('target-event');
    expect(agendaElectionSectionMock.mock.calls[0]?.[0]).toEqual(
      expect.objectContaining({ delegateTargetEventId: 'target-event' })
    );
  });

  it('passes the vote dialog document preview content to the vote dialog', () => {
    render(
      <EventAgendaItemDetailView
        {...buildProps()}
        voteDialogDocumentPreviewContent={<div data-testid="dialog-document-preview" />}
      />
    );

    expect(screen.getByTestId('dialog-document-preview')).toBeTruthy();
    expect(voteCastDialogMock.mock.calls[0]?.[0]).toEqual(
      expect.objectContaining({ documentPreviewContent: expect.anything() })
    );
  });

  it('uses only the fixed sandbox password for the tutorial amendment vote', async () => {
    const props = buildProps();
    const castAmendmentVote = vi.fn();
    const handleVoteClick = vi.fn();
    const verifyVotingPassword = vi.fn().mockResolvedValue(undefined);
    const finalVote = {
      id: 'final-amendment-vote',
      title: 'Klimafitte Euckenstraße annehmen',
      status: 'closed',
      majority_type: 'relative',
      ballot_visibility: 'named',
      offline_tallies: [],
      closing_end_time: null,
    };

    render(
      <EventAgendaItemDetailView
        {...props}
        agendaItem={{
          ...props.agendaItem,
          title: 'Klimafitte Euckenstraße beschließen',
          type: 'amendment',
          amendment_id: 'tutorial-amendment',
          amendment: {
            id: 'tutorial-amendment',
            title: 'Klimafitte Euckenstraße: geschützter Radweg und Baumreihe',
            change_requests: [],
          },
        }}
        event={{
          ...props.event,
          title: 'Werkstatt Klimafitte Euckenstraße',
          tutorial_run_id: 'tutorial-run-1',
        }}
        election={null}
        vote={finalVote}
        choices={[
          { id: 'accept', label: 'Ja', semantic_key: 'accept' },
          { id: 'reject', label: 'Nein', semantic_key: 'reject' },
        ]}
        isVoteInCRList
        isCRToolbarActive
        selectedCRToolbarItem={{ id: 'synthetic-closing-vote', vote: finalVote }}
        selectedCRChoices={[{ id: 'synthetic-choice', label: 'Modified' }]}
        crDisplayItems={[{ id: 'synthetic-closing-vote', vote: finalVote }]}
        verifyVotingPassword={verifyVotingPassword}
        actionBarHook={{
          ...props.actionBarHook,
          handleVoteClick,
          voteCasting: {
            ...props.actionBarHook.voteCasting,
            castAmendmentVote,
          },
        }}
      />
    );

    expect(screen.getByText('Baumstandorte klimaresilient planen')).toBeTruthy();
    expect(screen.getByText('Lieferzonen zeitlich sichern')).toBeTruthy();
    expect(
      document.querySelector('[data-tutorial-anchor="tutorial-amendment-change-requests"]')
    ).not.toBeNull();
    expect(
      document.querySelector('[data-tutorial-anchor="tutorial-amendment-result"]')
    ).not.toBeNull();

    const actionBarProps = agendaActionBarMock.mock.calls.at(-1)?.[0];
    expect(actionBarProps).toEqual(
      expect.objectContaining({
        onVoteClick: handleVoteClick,
        hasPreviousChangeRequest: undefined,
        hasNextChangeRequest: undefined,
      })
    );
    expect(actionBarProps?.currentAgendaItem).toEqual(
      expect.objectContaining({ vote: { id: 'final-amendment-vote' } })
    );

    const dialogProps = voteCastDialogMock.mock.calls.at(-1)?.[0];
    expect(dialogProps).toEqual(
      expect.objectContaining({
        title: 'Klimafitte Euckenstraße beschließen',
        onCastVote: castAmendmentVote,
        tutorialAnchor: 'agenda-amendment-vote',
        requirePassword: true,
      })
    );
    expect(dialogProps?.choices).toEqual([
      { id: 'accept', label: 'Ja', semanticKey: 'accept' },
      { id: 'reject', label: 'Nein', semanticKey: 'reject' },
    ]);

    const submitPassword = dialogProps?.onPasswordSubmit as
      ((password: string) => Promise<void>) | undefined;
    expect(submitPassword).toBeTypeOf('function');
    await expect(submitPassword?.('1234')).resolves.toBeUndefined();
    expect(verifyVotingPassword).not.toHaveBeenCalled();

    await expect(submitPassword?.('9999')).rejects.toThrow(
      'Invalid tutorial voting password. Use 1234.'
    );
    expect(verifyVotingPassword).not.toHaveBeenCalled();
  });

  it('delegates 1234 to the real password verifier outside the tutorial', async () => {
    const props = buildProps();
    const verifyVotingPassword = vi.fn().mockResolvedValue(undefined);

    render(<EventAgendaItemDetailView {...props} verifyVotingPassword={verifyVotingPassword} />);

    const dialogProps = voteCastDialogMock.mock.calls.at(-1)?.[0];
    expect(dialogProps).toEqual(expect.objectContaining({ requirePassword: true }));

    const submitPassword = dialogProps?.onPasswordSubmit as
      ((password: string) => Promise<void>) | undefined;
    await expect(submitPassword?.('1234')).resolves.toBeUndefined();
    expect(verifyVotingPassword).toHaveBeenCalledOnce();
    expect(verifyVotingPassword).toHaveBeenCalledWith('1234');
  });

  it('uses the fixed sandbox password for the tutorial election', async () => {
    const props = buildProps();
    const verifyVotingPassword = vi.fn().mockResolvedValue(undefined);

    render(
      <EventAgendaItemDetailView
        {...props}
        event={{ ...props.event, tutorial_run_id: 'tutorial-run-1' }}
        verifyVotingPassword={verifyVotingPassword}
      />
    );

    const dialogProps = voteCastDialogMock.mock.calls.at(-1)?.[0];
    expect(dialogProps).toEqual(
      expect.objectContaining({
        tutorialAnchor: 'agenda-election-vote',
        requirePassword: true,
      })
    );

    const submitPassword = dialogProps?.onPasswordSubmit as
      ((password: string) => Promise<void>) | undefined;
    await expect(submitPassword?.('1234')).resolves.toBeUndefined();
    await expect(submitPassword?.('4321')).rejects.toThrow(
      'Invalid tutorial voting password. Use 1234.'
    );
    expect(verifyVotingPassword).not.toHaveBeenCalled();
  });

  it('keeps the tally action but hides the vote action for offline sequence votes', () => {
    const props = buildProps();
    const handleOpenOfflineTallyDialog = vi.fn();
    const handleVoteClick = vi.fn();

    render(
      <EventAgendaItemDetailView
        {...props}
        attendanceMode="offline"
        isCRToolbarActive
        toolbarVotingPhase="indication"
        selectedCRToolbarItem={{
          id: 'variant-sequence-item',
          vote: { id: 'variant-vote-1' },
        }}
        selectedCRChoices={[{ id: 'choice-yes', label: 'Yes' }]}
        showOfflineTallyButton
        handleOpenOfflineTallyDialog={handleOpenOfflineTallyDialog}
        actionBarHook={{
          ...props.actionBarHook,
          handleVoteClick,
        }}
      />
    );

    const actionBarProps = agendaActionBarMock.mock.calls.at(-1)?.[0];

    expect(actionBarProps).toEqual(
      expect.objectContaining({
        showOfflineTallyButton: true,
        onOfflineTallyClick: handleOpenOfflineTallyDialog,
        onVoteClick: undefined,
      })
    );
  });

  it('keeps change request card vote actions visible but unavailable for offline event-suggestion votes', () => {
    const props = buildProps();
    const handleVoteClick = vi.fn();
    const crItem = {
      id: 'branch-1-cr-1',
      vote: { id: 'vote-cr-1' },
    };

    render(
      <EventAgendaItemDetailView
        {...props}
        attendanceMode="offline"
        agendaItem={{
          ...props.agendaItem,
          amendment_id: 'amendment-1',
          amendment: { editing_mode: 'suggest_event' },
        }}
        actionBarHook={{
          ...props.actionBarHook,
          handleVoteClick,
        }}
        crDisplayItems={[crItem]}
        isCRVotingActive
      />
    );

    const actionBarProps = agendaActionBarMock.mock.calls.at(-1)?.[0];
    const listProps = changeRequestCardsListMock.mock.calls.at(-1)?.[0];

    expect(actionBarProps).toEqual(expect.objectContaining({ onVoteClick: undefined }));
    expect(listProps).toEqual(
      expect.objectContaining({
        canVote: false,
        voteDisabledTooltip:
          'Im Offline-Modus können keine Online-Stimmungsabgaben abgegeben werden. Wechsle für Indication Votes in den Online- oder Hybrid-Modus.',
      })
    );
    expect(typeof listProps?.onOpenVoteDialog).toBe('function');
    expect(handleVoteClick).not.toHaveBeenCalled();
  });

  it('keeps the vote action available for hybrid sequence votes', () => {
    const props = buildProps();
    const handleOpenOfflineTallyDialog = vi.fn();
    const handleVoteClick = vi.fn();

    render(
      <EventAgendaItemDetailView
        {...props}
        attendanceMode="hybrid"
        isCRToolbarActive
        toolbarVotingPhase="indication"
        selectedCRToolbarItem={{
          id: 'variant-sequence-item',
          vote: { id: 'variant-vote-1' },
        }}
        selectedCRChoices={[{ id: 'choice-yes', label: 'Yes' }]}
        showOfflineTallyButton
        handleOpenOfflineTallyDialog={handleOpenOfflineTallyDialog}
        actionBarHook={{
          ...props.actionBarHook,
          handleVoteClick,
        }}
      />
    );

    const actionBarProps = agendaActionBarMock.mock.calls.at(-1)?.[0];

    expect(actionBarProps).toEqual(
      expect.objectContaining({
        showOfflineTallyButton: true,
        onOfflineTallyClick: handleOpenOfflineTallyDialog,
        onVoteClick: handleVoteClick,
      })
    );
  });

  it('hides the vote action for change request placeholders without choices', () => {
    const props = buildProps();
    const handleVoteClick = vi.fn();

    render(
      <EventAgendaItemDetailView
        {...props}
        attendanceMode="hybrid"
        isCRToolbarActive
        toolbarVotingPhase="indication"
        selectedCRToolbarItem={{
          id: 'agenda-vote-placeholder-change-request-votes',
          _voteStepKind: 'change_request_votes_placeholder',
          _votePlaceholder: true,
          vote: null,
        }}
        selectedCRChoices={[]}
        actionBarHook={{
          ...props.actionBarHook,
          handleVoteClick,
        }}
      />
    );

    const actionBarProps = agendaActionBarMock.mock.calls.at(-1)?.[0];

    expect(actionBarProps).toEqual(
      expect.objectContaining({
        onVoteClick: undefined,
      })
    );
  });

  it('wires change request card final starts through the sequence-aware handler', () => {
    const props = buildProps();
    const handleStartSequenceFinalVote = vi.fn();
    const startFinalPhase = vi.fn();

    render(
      <EventAgendaItemDetailView
        {...props}
        agendaItem={{
          ...props.agendaItem,
          amendment_id: 'amendment-1',
          amendment: { editing_mode: 'event_final_closing_vote' },
        }}
        canManageVoteSequence
        detailRuntimeStatus="in-progress"
        isCRVotingActive
        crDisplayItems={[
          {
            id: 'agenda-vote-placeholder-change-request-votes',
            _voteStepKind: 'change_request_votes_placeholder',
            _votePlaceholder: true,
            vote: null,
          },
        ]}
        handleStartSequenceFinalVote={handleStartSequenceFinalVote}
        startFinalPhase={startFinalPhase}
      />
    );

    const listProps = changeRequestCardsListMock.mock.calls.at(-1)?.[0];

    expect(listProps).toEqual(
      expect.objectContaining({
        hideInlineVotingControls: true,
        onStartFinal: handleStartSequenceFinalVote,
      })
    );
    expect(listProps?.onStartFinal).not.toBe(startFinalPhase);
  });

  it('keeps the change request card vote dialog opener available before the agenda item is active', () => {
    const props = buildProps();
    const handleVoteClick = vi.fn();
    const setSelectedCRToolbarItemId = vi.fn();
    const crItem = {
      id: 'branch-2-cr-1',
      vote: { id: 'vote-cr-1' },
    };

    render(
      <EventAgendaItemDetailView
        {...props}
        agendaItem={{
          ...props.agendaItem,
          amendment_id: 'amendment-1',
          amendment: { editing_mode: 'event_final_closing_vote' },
        }}
        actionBarHook={{
          ...props.actionBarHook,
          handleVoteClick,
        }}
        crDisplayItems={[crItem]}
        detailRuntimeStatus="pending"
        isCRVotingActive
        setSelectedCRToolbarItemId={setSelectedCRToolbarItemId}
      />
    );

    const listProps = changeRequestCardsListMock.mock.calls.at(-1)?.[0];
    const onOpenVoteDialog = listProps?.onOpenVoteDialog;

    expect(typeof onOpenVoteDialog).toBe('function');

    if (typeof onOpenVoteDialog !== 'function') {
      throw new Error('Expected the change request vote dialog callback to be available');
    }
    onOpenVoteDialog(crItem.id);

    expect(setSelectedCRToolbarItemId).toHaveBeenCalledWith(crItem.id);
    expect(handleVoteClick).toHaveBeenCalledTimes(1);
  });

  it('does not expose the toolbar vote click for synthetic change request rows', () => {
    const props = buildProps();
    const handleVoteClick = vi.fn();
    const selectedCRToolbarItem = {
      id: 'mock-cr-cr-row-1',
      vote: {
        id: 'mock-vote-cr-row-1',
      },
    };

    render(
      <EventAgendaItemDetailView
        {...props}
        agendaItem={{
          ...props.agendaItem,
          amendment_id: 'amendment-1',
          amendment: { editing_mode: 'event_final_closing_vote' },
        }}
        actionBarHook={{
          ...props.actionBarHook,
          handleVoteClick,
        }}
        isCRToolbarActive
        isCRVotingActive
        selectedCRToolbarItem={selectedCRToolbarItem}
        selectedCRChoices={[{ id: 'mock-choice-yes-cr-row-1', label: 'Yes' }]}
        toolbarVotingPhase="indication"
      />
    );

    const actionBarProps = agendaActionBarMock.mock.calls.at(-1)?.[0];

    expect(actionBarProps).toEqual(expect.objectContaining({ onVoteClick: undefined }));
  });

  it('withholds change request final start controls until the agenda item is active', () => {
    const props = buildProps();
    const handleStartSequenceFinalVote = vi.fn();
    const handleToolbarStartFinalVote = vi.fn();
    const selectedCRToolbarItem = {
      id: 'branch-2-cr-1',
      vote: { id: 'vote-cr-1' },
    };
    const activeProps = {
      ...props,
      agendaItem: {
        ...props.agendaItem,
        amendment_id: 'amendment-1',
        amendment: { editing_mode: 'event_final_closing_vote' },
      },
      canManageVoteSequence: true,
      canStartSelectedCRFinalVote: true,
      crDisplayItems: [selectedCRToolbarItem],
      detailRuntimeStatus: 'pending',
      handleStartSequenceFinalVote,
      handleToolbarStartFinalVote,
      isCRToolbarActive: true,
      isCRVotingActive: true,
      selectedCRPhase: 'indication',
      selectedCRToolbarItem,
      selectedCRChoices: [{ id: 'choice-yes', label: 'Yes' }],
      toolbarVotingPhase: 'indication',
    };

    const { rerender } = render(<EventAgendaItemDetailView {...activeProps} />);

    let actionBarProps = agendaActionBarMock.mock.calls.at(-1)?.[0];
    let listProps = changeRequestCardsListMock.mock.calls.at(-1)?.[0];

    expect(actionBarProps).toEqual(expect.objectContaining({ onStartFinalVote: undefined }));
    expect(listProps).toEqual(
      expect.objectContaining({
        canManage: false,
        onStartFinal: undefined,
      })
    );

    rerender(<EventAgendaItemDetailView {...activeProps} detailRuntimeStatus="in-progress" />);

    actionBarProps = agendaActionBarMock.mock.calls.at(-1)?.[0];
    listProps = changeRequestCardsListMock.mock.calls.at(-1)?.[0];

    expect(actionBarProps).toEqual(
      expect.objectContaining({ onStartFinalVote: handleToolbarStartFinalVote })
    );
    expect(listProps).toEqual(
      expect.objectContaining({
        canManage: true,
        onStartFinal: handleStartSequenceFinalVote,
      })
    );

    rerender(
      <EventAgendaItemDetailView
        {...activeProps}
        detailRuntimeStatus="in-progress"
        canStartSelectedCRFinalVote={false}
      />
    );

    actionBarProps = agendaActionBarMock.mock.calls.at(-1)?.[0];
    expect(actionBarProps).toEqual(expect.objectContaining({ onStartFinalVote: undefined }));
  });

  it('wires the top bar jump action to the next startable voting step', () => {
    const props = buildProps();
    const handleJumpToNextStartableSequenceItem = vi.fn();
    const selectedCRToolbarItem = {
      id: 'closed-cr',
      status: 'completed',
      vote: { id: 'vote-closed', status: 'closed' },
    };
    const nextStartableSequenceItem = {
      id: 'next-cr',
      status: 'voting',
      vote: { id: 'vote-next', status: 'indicative' },
    };

    render(
      <EventAgendaItemDetailView
        {...props}
        agendaItem={{
          ...props.agendaItem,
          amendment_id: 'amendment-1',
          amendment: { editing_mode: 'event_final_closing_vote' },
        }}
        canManageVoteSequence
        detailRuntimeStatus="in-progress"
        isCRToolbarActive
        isCRVotingActive
        selectedCRToolbarItem={selectedCRToolbarItem}
        nextStartableSequenceItem={nextStartableSequenceItem}
        toolbarVotingPhase="closed"
        handleJumpToNextStartableSequenceItem={handleJumpToNextStartableSequenceItem}
      />
    );

    const actionBarProps = agendaActionBarMock.mock.calls.at(-1)?.[0];

    expect(actionBarProps).toEqual(
      expect.objectContaining({
        onJumpToNextVoteStep: handleJumpToNextStartableSequenceItem,
        jumpToNextVoteStepTooltip: 'Next voting step',
      })
    );

    const onJumpToNextVoteStep = actionBarProps?.onJumpToNextVoteStep;
    if (typeof onJumpToNextVoteStep !== 'function') {
      throw new Error('Expected the jump-to-next-vote-step callback to be available');
    }
    onJumpToNextVoteStep();

    expect(handleJumpToNextStartableSequenceItem).toHaveBeenCalledTimes(1);
  });

  it('does not expose the top bar jump action when the selected step is startable', () => {
    const props = buildProps();
    const handleJumpToNextStartableSequenceItem = vi.fn();
    const selectedCRToolbarItem = {
      id: 'selected-cr',
      status: 'voting',
      vote: { id: 'vote-selected', status: 'indicative' },
    };

    render(
      <EventAgendaItemDetailView
        {...props}
        agendaItem={{
          ...props.agendaItem,
          amendment_id: 'amendment-1',
          amendment: { editing_mode: 'event_final_closing_vote' },
        }}
        canManageVoteSequence
        detailRuntimeStatus="in-progress"
        isCRToolbarActive
        isCRVotingActive
        selectedCRToolbarItem={selectedCRToolbarItem}
        nextStartableSequenceItem={null}
        toolbarVotingPhase="indication"
        handleJumpToNextStartableSequenceItem={handleJumpToNextStartableSequenceItem}
      />
    );

    const actionBarProps = agendaActionBarMock.mock.calls.at(-1)?.[0];

    expect(actionBarProps).toEqual(
      expect.objectContaining({
        onJumpToNextVoteStep: undefined,
      })
    );
    expect(handleJumpToNextStartableSequenceItem).not.toHaveBeenCalled();
  });

  it('does not render the branch switcher when only one branch is selectable', () => {
    const props = buildProps();
    const branchBItem = {
      id: 'branch-b-cr',
      change_request_id: 'cr-branch-b',
      status: 'pending',
      is_closing_vote: false,
      change_request: {
        id: 'cr-branch-b',
        title: 'Branch B CR',
        process_branch_id: 'branch-b',
      },
    };

    render(
      <EventAgendaItemDetailView
        {...props}
        agendaItem={{
          ...props.agendaItem,
          amendment_id: 'amendment-1',
          amendment: { id: 'amendment-1', editing_mode: 'event_final_closing_vote' },
        }}
        branchSelectorBranches={[{ id: 'branch-b', created_at: 2, title: 'Branch B' }]}
        selectedBranchId="branch-b"
        onBranchChange={vi.fn()}
        crDisplayItems={[branchBItem]}
      />
    );

    expect(screen.queryByTestId('amendment-branch-selector-section')).toBeNull();
    expect(screen.getByTestId('change-request-cards-list').getAttribute('data-item-ids')).toBe(
      'branch-b-cr'
    );
    expect(changeRequestCardsListMock.mock.calls.at(-1)?.[0]).toEqual(
      expect.objectContaining({
        items: [branchBItem],
        sequenceInterstitial: null,
      })
    );
  });

  it('renders the branch switcher inside the change request sequence for multiple selectable branches', () => {
    const props = buildProps();
    const onBranchChange = vi.fn();
    const branchBItem = {
      id: 'branch-b-cr',
      change_request_id: 'cr-branch-b',
      status: 'pending',
      is_closing_vote: false,
      change_request: {
        id: 'cr-branch-b',
        title: 'Branch B CR',
        process_branch_id: 'branch-b',
      },
    };

    render(
      <EventAgendaItemDetailView
        {...props}
        agendaItem={{
          ...props.agendaItem,
          amendment_id: 'amendment-1',
          amendment: { id: 'amendment-1', editing_mode: 'event_final_closing_vote' },
        }}
        branchSelectorBranches={[
          { id: 'branch-a', created_at: 1, title: 'Branch A' },
          { id: 'branch-b', created_at: 2, title: 'Branch B' },
        ]}
        selectedBranchId="branch-b"
        branchDiffCandidates={[]}
        defaultBranchDiffRightCandidateId="branch-b"
        onBranchChange={onBranchChange}
        crDisplayItems={[branchBItem]}
      />
    );

    expect(screen.getByTestId('amendment-branch-selector-section')).toBeTruthy();
    expect(
      screen
        .getByTestId('amendment-branch-selector-section')
        .getAttribute('data-selected-branch-id')
    ).toBe('branch-b');
    expect(screen.getByTestId('change-request-cards-list').getAttribute('data-item-ids')).toBe(
      'branch-b-cr'
    );
    expect(changeRequestCardsListMock.mock.calls.at(-1)?.[0]).toEqual(
      expect.objectContaining({
        items: [branchBItem],
        sequenceInterstitial: expect.anything(),
      })
    );
    expect(amendmentBranchSelectorSectionMock.mock.calls.at(-1)?.[0]).toEqual(
      expect.objectContaining({
        variant: 'inline',
        selectedBranchId: 'branch-b',
        onBranchChange,
      })
    );
  });

  it('renders loading and missing-record boundaries', () => {
    const props = buildProps();
    const { rerender } = render(<EventAgendaItemDetailView {...props} isLoading />);
    expect(document.querySelector('.animate-pulse')).not.toBeNull();

    rerender(<EventAgendaItemDetailView {...props} agendaItem={null} />);
    expect(document.body.textContent).toContain(
      'generated.inline.0051_tagesordnungspunkt_nicht_gefunden_6faf6631'
    );
    expect(screen.getByRole('link').getAttribute('href')).toBe('/event/event-1/agenda');

    rerender(<EventAgendaItemDetailView {...props} event={null} />);
    expect(document.body.textContent).toContain(
      'generated.inline.0051_tagesordnungspunkt_nicht_gefunden_6faf6631'
    );
  });

  it('maps rich election, vote, timing, tally, and navigation fallbacks', async () => {
    const props = buildProps();
    const navigate = vi.fn();
    const setNamedResultsTarget = vi.fn();
    const setPasswordError = vi.fn();
    const setIsPasswordVerifying = vi.fn();
    const verifyVotingPassword = vi.fn().mockRejectedValue('denied');
    const candidates = [
      {
        id: 'full',
        user: { first_name: 'Ada', last_name: 'Lovelace', email: 'ada@test', avatar: 'a.png' },
      },
      { id: 'email', user: { first_name: '', last_name: '', email: 'mail@test' } },
      { id: 'fallback-user', user: { first_name: '', last_name: '', email: '' } },
      { id: 'named', name: 'Named candidate' },
      { id: 'fallback-candidate' },
    ];
    render(
      <EventAgendaItemDetailView
        {...props}
        navigate={navigate}
        user={null}
        agendaItem={{
          ...props.agendaItem,
          title: '',
          description: null,
          type: '',
          duration: 10,
          scheduled_time: '2026-01-01T10:00:00.000Z',
          amendment: { id: 'amendment-1', reason: 'Fallback reason', group: { id: 'group-1' } },
        }}
        election={{
          ...props.election,
          title: null,
          election_mode: 'single',
          seat_count: undefined,
          offline_tallies: undefined,
          ballot_visibility: 'named',
        }}
        vote={{
          id: 'vote-1',
          title: '',
          status: 'closed',
          ballot_visibility: 'named',
          offline_tallies: undefined,
          closing_end_time: Date.parse('2026-01-01T11:00:00.000Z'),
        }}
        candidates={candidates}
        choices={[
          { id: 'yes', label: 'Yes', semantic_key: 'accept', order_index: 1 },
          { id: 'fallback', label: '', semantic_key: undefined, order_index: 2 },
        ]}
        delegateTargetEvent={{ id: 'direct-event', title: 'Direct target' }}
        toolbarAgendaItem={{ id: 'toolbar-item', title: 'Toolbar item' }}
        toolbarAgendaItemTopNumber={2}
        namedResultsTarget="election"
        setNamedResultsTarget={setNamedResultsTarget}
        offlineTallyPhase={null}
        offlineTallyEntity={{
          kind: 'election',
          title: null,
          choices: undefined,
          tallies: undefined,
          maxTotalVotes: undefined,
          maxPerEntryVotes: undefined,
          participantCount: undefined,
          votesPerParticipant: undefined,
        }}
        verifyVotingPassword={verifyVotingPassword}
        setPasswordError={setPasswordError}
        setIsPasswordVerifying={setIsPasswordVerifying}
      />
    );

    const contextProps = requireDefined(agendaItemContextCardMock.mock.calls.at(-1)?.[0]);
    (contextProps.onAmendmentGroupClick as (id: string) => void)('group-2');
    (contextProps.onAmendmentEventClick as (id: string) => void)('event-2');
    const actionProps = requireDefined(agendaActionBarMock.mock.calls.at(-1)?.[0]);
    (actionProps.onBackToAgenda as () => void)();
    (actionProps.onOpenCurrentItem as () => void)();
    expect(navigate).toHaveBeenCalledTimes(4);

    expect(agendaElectionSectionMock.mock.calls.at(-1)?.[0]).toEqual(
      expect.objectContaining({
        roleName: 'features.events.agenda.role',
        delegateTargetEventId: 'direct-event',
        delegateTargetEventTitle: 'Direct target',
      })
    );
    const electionSectionProps = requireDefined(
      agendaElectionSectionMock.mock.calls.at(-1)?.[0]
    ) as unknown as { onOpenNamedResults: () => void };
    electionSectionProps.onOpenNamedResults();
    const voteSectionProps = requireDefined(agendaVoteSectionMock.mock.calls.at(-1)?.[0]);
    (voteSectionProps.onOpenNamedResults as () => void)();
    expect(setNamedResultsTarget).toHaveBeenCalledWith('election');
    expect(setNamedResultsTarget).toHaveBeenCalledWith('vote');

    const namedProps = requireDefined(namedBallotResultsDialogMock.mock.calls.at(-1)?.[0]);
    (namedProps.onOpenChange as (open: boolean) => void)(true);
    (namedProps.onOpenChange as (open: boolean) => void)(false);
    expect(setNamedResultsTarget).toHaveBeenCalledWith(null);

    expect(offlineTallyDialogMock.mock.calls.at(-1)?.[0]).toEqual(
      expect.objectContaining({
        phase: 'indicative',
        choices: [],
        tallies: [],
        maxTotalVotes: null,
        maxPerEntryVotes: null,
        participantCount: null,
        votesPerParticipant: null,
      })
    );
    expect(requireDefined(agendaActiveItemHeaderMock.mock.calls.at(-1)?.[0]).timing).toEqual(
      expect.objectContaining({
        startAt: Date.parse('2026-01-01T10:00:00.000Z'),
        endAt: Date.parse('2026-01-01T10:10:00.000Z'),
        votingEndAt: Date.parse('2026-01-01T11:00:00.000Z'),
        startIsEstimated: true,
        endIsEstimated: true,
      })
    );

    const dialogProps = requireDefined(voteCastDialogMock.mock.calls.at(-1)?.[0]);
    expect(dialogProps.candidates).toEqual([
      expect.objectContaining({ name: 'Ada Lovelace', avatar: 'a.png' }),
      expect.objectContaining({ name: 'mail@test' }),
      expect.objectContaining({ name: 'features.events.agenda.candidate' }),
      expect.objectContaining({ name: 'Named candidate' }),
      expect.objectContaining({ name: 'features.events.agenda.candidate' }),
    ]);
    expect(dialogProps.choices).toEqual([
      { id: 'yes', label: 'Yes', semanticKey: 'accept' },
      { id: 'fallback', label: 'features.agendas.fallbacks.choice', semanticKey: null },
    ]);
    await expect(
      (dialogProps.onPasswordSubmit as (password: string) => Promise<void>)('bad')
    ).rejects.toBe('denied');
    expect(setPasswordError).toHaveBeenCalledWith(
      'generated.inline.0010_verification_failed_e10d7e51'
    );
    expect(setIsPasswordVerifying).toHaveBeenNthCalledWith(1, true);
    expect(setIsPasswordVerifying).toHaveBeenLastCalledWith(false);
  });

  it('derives tutorial change requests from persisted and discussion sources', () => {
    const props = buildProps();
    const persistedAgendaItem = {
      ...props.agendaItem,
      title: 'Different title',
      type: 'amendment',
      amendment_id: 'tutorial-amendment',
      amendment: {
        id: 'tutorial-amendment',
        title: 'Klimafitte Euckenstraße: geschützter Radweg und Baumreihe',
        change_requests: [
          { id: 'persisted-empty', title: null, status: null, description: null, new_text: null },
        ],
      },
    };
    const { rerender } = render(
      <EventAgendaItemDetailView
        {...props}
        event={{ ...props.event, title: 'Werkstatt Klimafitte Euckenstraße' }}
        agendaItem={persistedAgendaItem}
        election={null}
      />
    );
    expect(document.body.textContent).toContain('Change Request 1');
    expect(document.body.textContent).toContain('open');

    rerender(
      <EventAgendaItemDetailView
        {...props}
        language="en"
        event={{ ...props.event, tutorial_run_id: 'tutorial-run' }}
        agendaItem={{
          ...persistedAgendaItem,
          amendment: {
            ...persistedAgendaItem.amendment,
            change_requests: [],
            discussions: [
              {
                changeRequestEntityId: 'entity-id',
                id: 'discussion-id',
                title: 'Discussion one',
                description: 'Description one',
                changeRequestStatus: 'accepted',
                status: 'open',
              },
              { id: 'discussion-two', title: 'Discussion two', status: 'closed' },
              {},
            ],
          },
        }}
        election={null}
      />
    );
    expect(document.body.textContent).toContain('Discussion one');
    expect(document.body.textContent).toContain('Discussion two');
    expect(document.body.textContent).toContain('Change Request 3');
  });

  it('covers empty record fallbacks, non-sequence controls, and accreditation', () => {
    const props = buildProps();
    const actionBarHook = {
      ...props.actionBarHook,
      canManageAgenda: true,
      hasVotingRight: true,
      canJoinSpeakerList: true,
    };
    const emptyAgendaItem = {
      id: 'empty-item',
      title: undefined,
      description: undefined,
      type: undefined,
      status: 'pending',
      duration: undefined,
      scheduled_time: null,
      start_time: null,
      end_time: null,
      activated_at: null,
      completed_at: null,
      amendment_id: null,
      amendment: null,
    };
    const { rerender } = render(
      <EventAgendaItemDetailView
        {...props}
        agendaItem={emptyAgendaItem}
        event={{ ...props.event, status: 'in-progress' }}
        user={null}
        election={null}
        vote={null}
        canManageAgenda
        canJoinSpeakerList
        hasVotingRight
        toolbarVotingPhase="pending"
        actionBarHook={actionBarHook}
      />
    );
    expect(screen.queryByTestId('agenda-detail-results')).toBeNull();
    expect(agendaActionBarMock.mock.calls.at(-1)?.[0]).toEqual(
      expect.objectContaining({
        onStartVote: props.actionBarHook.handleStartVote,
        onStartFinalVote: props.handleToolbarStartFinalVote,
        onCloseFinalVote: props.handleToolbarCloseVote,
        onJoinSpeakerList: props.actionBarHook.handleJoinSpeakerList,
      })
    );
    expect(agendaActiveItemHeaderMock.mock.calls.at(-1)?.[0]).toEqual(
      expect.objectContaining({
        title: 'Details',
        description: undefined,
        type: 'discussion',
      })
    );

    rerender(
      <EventAgendaItemDetailView
        {...props}
        agendaItem={{ ...emptyAgendaItem, type: 'accreditation' }}
        event={{ ...props.event, status: 'in-progress' }}
        election={null}
        vote={{
          id: 'anonymous-vote',
          title: '',
          ballot_visibility: 'anonymous',
          offline_tallies: [],
        }}
        toolbarVotingPhase="closed"
        actionBarHook={actionBarHook}
      />
    );
    expect(screen.getByTestId('accreditation-section')).toBeTruthy();
    expect(agendaVoteSectionMock.mock.calls.at(-1)?.[0].onOpenNamedResults).toBeUndefined();
    expect(agendaActionBarMock.mock.calls.at(-1)?.[0].onStartVote).toBeUndefined();
  });

  it('covers active change-request list and selector fallbacks', () => {
    const props = buildProps();
    const crItem = { id: 'cr-one', vote: { id: 'vote-one' } };
    render(
      <EventAgendaItemDetailView
        {...props}
        language="en"
        agendaItem={{
          ...props.agendaItem,
          title: undefined,
          type: 'amendment',
          amendment_id: 'amendment-one',
          amendment: { id: 'amendment-one', title: undefined, editing_mode: 'suggest_event' },
        }}
        election={null}
        branchSelectorBranches={[{ id: 'one' }, { id: 'two' }]}
        selectedBranchId={undefined}
        branchDiffCandidates={undefined}
        defaultBranchDiffRightCandidateId={undefined}
        onBranchChange={vi.fn()}
        crDisplayItems={[crItem]}
        isCRVotingActive
        detailRuntimeStatus="in-progress"
        hasVotingRight
        canManageVoteSequence
      />
    );
    expect(amendmentBranchSelectorSectionMock.mock.calls.at(-1)?.[0]).toEqual(
      expect.objectContaining({
        selectedBranchId: null,
        branchDiffCandidates: [],
        defaultDiffRightCandidateId: null,
      })
    );
    expect(changeRequestCardsListMock.mock.calls.at(-1)?.[0]).toEqual(
      expect.objectContaining({ canVote: true, amendmentId: 'amendment-one' })
    );
  });

  it('exposes each managed change-request toolbar phase and completion boundary', () => {
    const props = buildProps();
    const selected = { id: 'selected', vote: { id: 'selected-vote' } };
    const common = {
      ...props,
      agendaItem: {
        ...props.agendaItem,
        amendment_id: 'amendment-one',
        amendment: { id: 'amendment-one', editing_mode: 'event_final_closing_vote' },
      },
      election: null,
      canManageVoteSequence: true,
      detailRuntimeStatus: 'in-progress',
      isCRToolbarActive: true,
      isCRVotingActive: true,
      selectedCRToolbarItem: selected,
      selectedCRChoices: [{ id: 'yes', label: 'Yes' }],
      canStartSelectedCRFinalVote: true,
      effectiveClosingVoteItem: { id: 'closing', status: 'pending' },
    };
    const { rerender } = render(
      <EventAgendaItemDetailView {...common} toolbarVotingPhase="pending" />
    );
    expect(agendaActionBarMock.mock.calls.at(-1)?.[0]).toEqual(
      expect.objectContaining({
        onStartVote: props.handleToolbarStartVote,
        onCompleteItem: undefined,
      })
    );

    rerender(<EventAgendaItemDetailView {...common} toolbarVotingPhase="indication" />);
    expect(agendaActionBarMock.mock.calls.at(-1)?.[0].onStartFinalVote).toBe(
      props.handleToolbarStartFinalVote
    );

    rerender(
      <EventAgendaItemDetailView
        {...common}
        toolbarVotingPhase="final"
        effectiveClosingVoteItem={{ id: 'closing', status: 'completed' }}
      />
    );
    expect(agendaActionBarMock.mock.calls.at(-1)?.[0]).toEqual(
      expect.objectContaining({
        onCloseFinalVote: props.handleToolbarCloseVote,
        onCompleteItem: props.agendaNav.completeCurrentItem,
      })
    );
  });

  it('marks a closed tutorial election result and localizes its named-results title', () => {
    const props = buildProps();
    render(
      <EventAgendaItemDetailView
        {...props}
        language="en"
        event={{ ...props.event, tutorial_run_id: 'tutorial-run' }}
        election={{ ...props.election, status: 'closed', ballot_visibility: 'named' }}
        namedResultsTarget="election"
      />
    );

    expect(
      document.querySelector('[data-tutorial-anchor="tutorial-election-result"]')
    ).not.toBeNull();
    expect(namedBallotResultsDialogMock.mock.calls.at(-1)?.[0].title).toBe('District Chair');
  });
});
