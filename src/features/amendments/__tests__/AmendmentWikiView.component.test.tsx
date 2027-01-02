/* @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { translateWithLanguage } from '@/features/shared/hooks/use-translation';
import { AmendmentWikiView, type AmendmentWikiViewProps } from '../AmendmentWikiView';

const translations = vi.hoisted(() => ({
  'components.labels.branches': 'Branchen',
  'components.labels.changeRequests': 'Änderungsanträge',
  'components.labels.clones': 'Klone',
  'components.labels.collaborators': 'Mitarbeiter',
  'components.labels.subscribers': 'Abonnenten',
  'components.labels.supportingGroups': 'Unterstützende Gruppen',
}));
const directoryMock = vi.hoisted(() =>
  vi.fn(() => <div data-testid="wiki-participation-directory" />)
);

vi.mock('@/features/shared/hooks/use-translation', async importOriginal => ({
  translateWithLanguage: (
    await importOriginal<typeof import('@/features/shared/hooks/use-translation')>()
  ).translateWithLanguage,
  translate: (key: string, paramsOrFallback?: string | Record<string, unknown>) =>
    translations[key as keyof typeof translations] ??
    (typeof paramsOrFallback === 'string' ? paramsOrFallback : key),
  useTranslation: () => ({
    t: (key: string, paramsOrFallback?: string | Record<string, unknown>) =>
      translations[key as keyof typeof translations] ??
      (typeof paramsOrFallback === 'string' ? paramsOrFallback : key),
  }),
}));

vi.mock('@/features/shared/ui/status', () => ({
  BadgeControl: ({ children }: { children: ReactNode }) => <span>{children}</span>,
  EditingModeBadge: ({ mode }: { mode: string }) => (
    <span data-testid="editing-mode-badge" data-mode={mode} />
  ),
  VisibilityBadge: ({ children, ...props }: { children: ReactNode }) => (
    <span {...props}>{children}</span>
  ),
}));

vi.mock('@/features/shared/ui/action-buttons', () => ({
  MembershipButton: ({
    'data-action-id': actionId,
    onRequest,
  }: {
    'data-action-id': string;
    onRequest: () => void;
  }) => (
    <button type="button" data-action-id={actionId} onClick={onRequest}>
      Membership
    </button>
  ),
  SubscribeButton: ({
    'data-action-id': actionId,
    onToggleSubscribe,
  }: {
    'data-action-id': string;
    onToggleSubscribe: () => void;
  }) => (
    <button type="button" data-action-id={actionId} onClick={onToggleSubscribe}>
      Subscribe
    </button>
  ),
}));

vi.mock('@/features/shared/ui/action-buttons/ShareButton.tsx', () => ({
  ShareButton: ({ 'data-action-id': actionId }: { 'data-action-id': string }) => (
    <button type="button" data-action-id={actionId}>
      Share
    </button>
  ),
}));

vi.mock('@/features/shared/ui/hashtags', () => ({
  HashtagDisplay: ({ badgeClassName }: { badgeClassName?: string }) => (
    <div data-testid="hashtags" data-badge-class-name={badgeClassName} />
  ),
}));

vi.mock('@/features/shared/ui/voting', () => ({
  VoteButtons: ({ presentation }: { presentation?: string }) => (
    <div data-testid="vote-buttons" data-presentation={presentation} />
  ),
}));

vi.mock('@/features/shared/ui/wiki', () => ({
  EntityWikiMedia: () => <div data-testid="entity-wiki-media" />,
  InfoTabs: () => <div data-testid="info-tabs" />,
  WikiParticipationDirectory: directoryMock,
  getWikiParticipationName: (user: any) => user?.name ?? user?.handle ?? 'Collaborator',
  isVisibleWikiParticipationStatus: (status: string) => status !== 'hidden',
  normalizeWikiParticipationRole: (role: any) =>
    role?.id ? { id: role.id, name: role.name ?? role.id } : null,
}));

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, params, ...props }: any) => (
    <a href={params?.id ? to.replace('$id', params.id) : to} {...props}>
      {children}
    </a>
  ),
}));

vi.mock('@/features/timeline/ui/cards/GroupTimelineCard', () => ({
  GroupTimelineCard: ({ group }: any) => <div data-testid="supporter-card">{group.name}</div>,
}));

vi.mock('@/features/amendments/ui/SupporterStatusBadge', () => ({
  SupporterStatusBadge: ({ status }: any) => <span>{status}</span>,
}));

vi.mock('@/zero/queries', () => ({
  queries: {
    amendments: {
      collaboratorPage: (args: any) => args,
      collaboratorById: (args: any) => args,
    },
  },
}));

vi.mock('@/features/amendments/ui/TargetSelectionDialog', () => ({
  TargetSelectionDialog: () => <div data-testid="target-selection-dialog" />,
}));

vi.mock('@/features/auth/ui/AccessDenied', () => ({
  AccessDenied: () => <div data-testid="access-denied" />,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function t(key: string, fallback?: string) {
  return translations[key as keyof typeof translations] ?? fallback ?? key;
}

function changeRequests(count: number) {
  return Array.from({ length: count }, (_, index) => ({ id: `cr-${index + 1}` }));
}

function branches(count: number) {
  return Array.from({ length: count }, (_, index) => ({ id: `branch-${index + 1}` }));
}

function baseProps(amendmentOverrides: Record<string, unknown> = {}): AmendmentWikiViewProps {
  const amendment = {
    id: 'amendment-1',
    title: 'A1',
    preamble: 'A1 fixture preamble.',
    code: null,
    editing_mode: 'suggest_event',
    collaborator_count: 4,
    clone_count: 0,
    change_request_count: 58,
    change_requests: changeRequests(3),
    current_process_run: {
      branches: branches(2),
    },
    amendment_hashtags: [],
    image_url: null,
    video_url: null,
    youtube: null,
    ...amendmentOverrides,
  };

  return {
    amendmentId: 'amendment-1',
    t,
    user: { id: 'user-1' },
    isSubscribed: false,
    subscriberCount: 0,
    toggleSubscribe: vi.fn(),
    subscribeLoading: false,
    collaboration: {
      acceptInvitation: vi.fn(),
      collaboratorCount: 4,
      hasInvited: false,
      hasRequested: false,
      isCollaborator: false,
      isInvited: false,
      isLoading: false,
      leaveCollaboration: vi.fn(),
      requestCollaboration: vi.fn(),
      status: null,
    },
    amendment,
    roles: [],
    collaborators: [],
    supporterDirectoryItems: [],
    supportingGroupCount: 0,
    clones: [],
    clonedFrom: null,
    totalSupportingMembers: 0,
    targetCollaborator: null,
    targetGroup: null,
    evaluationModeLabel: null,
    evaluationConfigurationSummary: null,
    implementationStatus: null,
    implementationDisplayStatus: null,
    evaluationEvent: null,
    evaluationAgendaItem: null,
    evaluationVoteOutcomeLabel: null,
    evaluationDueDateLabel: null,
    hasImplementationEvaluation: false,
    supporterMapItems: [],
    upvotes: 0,
    downvotes: 0,
    currentVoteValue: 0,
    handleVote: vi.fn(),
    cloneDialogOpen: false,
    setCloneDialogOpen: vi.fn(),
    isCloning: false,
    handleClone: vi.fn(),
    handleConfirmClone: vi.fn(),
    normalizedVoteValue: 0,
    supporterDirectorySection: <div data-testid="supporter-directory-section" />,
  };
}

function valueForStat(label: string) {
  const labelNode = screen.getByText(label);
  return labelNode.previousElementSibling?.textContent;
}

describe('AmendmentWikiView stats', () => {
  it('links the target group avatar and name to its group page', () => {
    render(
      <AmendmentWikiView
        {...baseProps()}
        targetGroup={{ id: 'group-1', name: 'Gruppe Eins', image_url: null }}
      />
    );

    const groupLink = screen.getByRole('link', { name: /Gruppe Eins/ });
    expect(groupLink.getAttribute('href')).toBe('/group/group-1');
    expect(groupLink.querySelector('[data-slot="avatar"]')).toBeTruthy();
  });

  it('provides activity to the author', () => {
    render(<AmendmentWikiView {...baseProps({ created_by_id: 'user-1' })} />);
    expect(screen.getByTestId('info-tabs')).toBeTruthy();
  });

  it.each([
    ['public', 'public'],
    ['authenticated', 'authenticated'],
    ['private', 'private'],
    [null, 'public'],
    ['unexpected', 'private'],
  ])('normalizes the %s visibility to one %s badge', (visibility, expected) => {
    const { container } = render(<AmendmentWikiView {...baseProps({ visibility })} />);

    const badges = container.querySelectorAll('[data-entity-visibility]');
    expect(badges).toHaveLength(1);
    expect(badges[0]?.getAttribute('data-entity-visibility')).toBe(expected);
    expect(badges[0]?.textContent).toBe(`common.visibility.${expected}`);
  });

  it('stacks the editing mode below the title on mobile and restores the row on desktop', () => {
    render(<AmendmentWikiView {...baseProps()} />);

    const title = screen.getByRole('heading', { level: 1, name: 'A1' });
    const titleGroup = title.parentElement;

    expect(titleGroup?.className).toContain('flex-col');
    expect(titleGroup?.className).toContain('md:flex-row');
    expect(titleGroup?.className).toContain('gap-2');
    expect(titleGroup?.className).toContain('items-center');
    expect(titleGroup?.className).toContain('items-start');
    expect(titleGroup?.hasAttribute('data-wiki-title')).toBe(true);
    const visibilityBadge = title.nextElementSibling?.firstElementChild;
    expect(visibilityBadge?.getAttribute('data-entity-visibility')).toBe('public');
    expect(visibilityBadge?.nextElementSibling).toBe(screen.getByTestId('editing-mode-badge'));

    const header = titleGroup?.parentElement;
    expect(header?.getAttribute('data-ui-identity')).toBe('amendment');
    expect(header?.closest('header[data-wiki-banner]')).toBeTruthy();
    const workflow = screen
      .getByRole('group', { name: 'Amendment workflow' })
      .closest('[data-slot=amendment-workflow]');
    expect(workflow?.previousElementSibling).toBe(screen.getByTestId('info-tabs'));
  });

  it('places mobile hashtags after the editing mode and keeps the desktop position', () => {
    render(
      <AmendmentWikiView
        {...baseProps({
          title: 'A very long amendment title',
          amendment_hashtags: [
            {
              id: 'amendment-tag-1',
              hashtag: { id: 'tag-1', tag: 'a-very-long-hashtag' },
            },
          ],
        })}
      />
    );

    const title = screen.getByRole('heading', {
      level: 1,
      name: 'A very long amendment title',
    });
    const titleGroup = title.parentElement;
    const hashtagDisplays = screen.getAllByTestId('hashtags');

    expect(title.className).toContain('min-w-0');
    expect(title.className).toContain('break-words');
    expect(titleGroup?.nextElementSibling).toBe(hashtagDisplays[0]?.parentElement);
    expect(hashtagDisplays[0]?.parentElement?.className).toContain('md:hidden');
    expect(hashtagDisplays[0]?.getAttribute('data-badge-class-name')).toContain('break-all');
    expect(hashtagDisplays[1]?.parentElement?.className).toContain('hidden');
    expect(hashtagDisplays[1]?.parentElement?.className).toContain('md:block');
  });

  it('shows only share actions to unauthenticated visitors', () => {
    render(<AmendmentWikiView {...baseProps()} user={null} />);

    expect(screen.getByRole('button', { name: 'Share' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Subscribe' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Membership' })).toBeNull();
    expect(screen.queryByTestId('vote-buttons')).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'generated.inline.0071_clone_d8cdb573' })
    ).toBeNull();
  });

  it('keeps amendment actions visible to authenticated users', () => {
    render(<AmendmentWikiView {...baseProps()} />);

    expect(screen.getByRole('button', { name: 'Subscribe' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Membership' })).toBeTruthy();
    expect(screen.getByTestId('vote-buttons').getAttribute('data-presentation')).toBe('surface');
    expect(
      screen.getByRole('button', { name: 'generated.inline.0071_clone_d8cdb573' })
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Share' })).toBeTruthy();
  });

  it('mounts clone selection only while open and removes it on close', () => {
    const props = baseProps();
    const view = render(<AmendmentWikiView {...props} cloneDialogOpen={false} />);
    expect(screen.queryByTestId('target-selection-dialog')).toBeNull();
    view.rerender(<AmendmentWikiView {...props} cloneDialogOpen />);
    expect(screen.getByTestId('target-selection-dialog')).toBeTruthy();
    view.rerender(<AmendmentWikiView {...props} cloneDialogOpen user={null} />);
    expect(screen.getByTestId('target-selection-dialog')).toBeTruthy();
    view.rerender(<AmendmentWikiView {...props} cloneDialogOpen={false} />);
    expect(screen.queryByTestId('target-selection-dialog')).toBeNull();
  });

  it('dispatches wiki participation and clone actions through stable intents', () => {
    const props = baseProps();
    const { container } = render(<AmendmentWikiView {...props} />);

    for (const actionId of [
      'amendments.wiki.toggle.subscription',
      'amendments.wiki.manage.collaboration',
      'amendments.wiki.clone.current',
    ]) {
      fireEvent.click(container.querySelector(`[data-action-id="${actionId}"]`)!);
    }
    expect(props.toggleSubscribe).toHaveBeenCalledOnce();
    expect(props.collaboration.requestCollaboration).toHaveBeenCalledOnce();
    expect(props.handleClone).toHaveBeenCalledOnce();
    expect(container.querySelector('[data-action-id="amendments.wiki.open.share"]')).toBeTruthy();
  });

  it('shows the number of current process branches', () => {
    render(<AmendmentWikiView {...baseProps()} />);

    expect(valueForStat('Branchen')).toBe('2');
  });

  it('uses the loaded visible change request relation before the denormalized counter', () => {
    render(<AmendmentWikiView {...baseProps()} />);

    expect(valueForStat('Änderungsanträge')).toBe('3');
    expect(screen.queryByText('58')).toBeNull();
  });

  it('falls back to zero when branch and change request relations are missing', () => {
    render(
      <AmendmentWikiView
        {...baseProps({
          change_request_count: undefined,
          change_requests: undefined,
          current_process_run: undefined,
        })}
      />
    );

    expect(valueForStat('Branchen')).toBe('0');
    expect(valueForStat('Änderungsanträge')).toBe('0');
  });

  it('renders the not-found terminal state', () => {
    const missing = render(<AmendmentWikiView {...baseProps()} amendment={null} />);
    expect(missing.container.textContent).toContain(
      'generated.inline.0066_amendment_not_found_3cea3d4d'
    );
  });

  describe('workflow result', () => {
    const creationBranch = { id: 'draft', status: 'pending_event', editing_mode: 'edit' };
    const votingBranch = {
      id: 'voting',
      status: 'in_vote',
      editing_mode: 'event_final_closing_vote',
    };
    const rejectedBranch = { id: 'rejected', status: 'rejected', resolution: 'rejected' };
    const acceptedBranch = { id: 'accepted', status: 'completed', resolution: 'accepted' };
    const mergeLoser = {
      ...rejectedBranch,
      id: 'merge-loser',
      resolution: 'merge_loser',
      editing_mode: 'rejected',
    };

    function expectResult(resultTitle: string, label: string, tone: string) {
      const resultList = screen.getByText(resultTitle).closest<HTMLElement>('[role="list"]')!;
      const rows = within(resultList).getAllByRole('listitem');
      expect(rows).toHaveLength(1);
      expect(rows[0].textContent).toBe(label);
      expect(rows[0].getAttribute('data-tone')).toBe(tone);
    }

    it.each([
      ['before a path is created', null, 'Decision pending', 'neutral'],
      ['during creation', { branches: [creationBranch] }, 'Decision pending', 'neutral'],
      ['after target acceptance', { branches: [acceptedBranch] }, 'Accepted', 'success'],
      ['after rejection along the path', { branches: [rejectedBranch] }, 'Rejected', 'danger'],
      [
        'with another path still open',
        { branches: [rejectedBranch, votingBranch] },
        'Decision pending',
        'neutral',
      ],
      [
        'after acceptance with a rejected path',
        { branches: [rejectedBranch, acceptedBranch] },
        'Accepted',
        'success',
      ],
      [
        'after acceptance with an open path',
        { branches: [votingBranch, acceptedBranch] },
        'Accepted',
        'success',
      ],
      [
        'after an intermediate approval and a tied vote',
        {
          branches: [
            {
              ...votingBranch,
              step_runs: [
                { order_index: 0, status: 'approved', decision_status: 'approved' },
                { order_index: 1, status: 'in_vote', decision_status: 'tie' },
              ],
            },
          ],
        },
        'Decision pending',
        'neutral',
      ],
      ['with only a merge loser', { branches: [mergeLoser] }, 'Decision pending', 'neutral'],
      [
        'with a merge loser and a rejected path',
        { branches: [mergeLoser, rejectedBranch] },
        'Rejected',
        'danger',
      ],
      [
        'with a legacy passed mode',
        { branches: [{ ...creationBranch, editing_mode: 'passed' }] },
        'Accepted',
        'success',
      ],
      [
        'with a legacy rejected status',
        { branches: [{ ...creationBranch, status: 'rejected' }] },
        'Rejected',
        'danger',
      ],
    ] as const)('shows one result %s', (_scenario, run, label, tone) => {
      render(
        <AmendmentWikiView
          {...baseProps({ current_process_run: run })}
          t={translateWithLanguage.bind(null, 'en')}
        />
      );

      expectResult('Result', label, tone);
    });

    it('shows the document mode and phase on amendments without branches', () => {
      render(
        <AmendmentWikiView
          {...baseProps({
            current_process_run: null,
            editing_mode: 'edit',
            document: { editing_mode: 'suggest_event' },
          })}
          t={translateWithLanguage.bind(null, 'en')}
        />
      );
      expect(screen.getByTestId('editing-mode-badge').getAttribute('data-mode')).toBe(
        'suggest_event'
      );
      const timeline = within(screen.getByRole('group', { name: 'Amendment workflow' }));
      expect(
        timeline
          .getByText('Decision making')
          .closest('[role="listitem"]')
          ?.classList.contains('civic-motion-timeline-item-active')
      ).toBe(true);
    });

    it('uses the active path to mark the current phase', () => {
      render(
        <AmendmentWikiView
          {...baseProps({
            current_process_run: {
              active_branch_id: votingBranch.id,
              branches: [creationBranch, votingBranch],
            },
          })}
          t={translateWithLanguage.bind(null, 'en')}
        />
      );

      const timeline = within(screen.getByRole('group', { name: 'Amendment workflow' }));
      const activeClass = 'civic-motion-timeline-item-active';
      const creationPhase = timeline.getByText('Creation').closest('[role="listitem"]');
      const decisionPhase = timeline.getByText('Decision making').closest('[role="listitem"]');
      expect(creationPhase?.classList.contains(activeClass)).toBe(false);
      expect(decisionPhase?.classList.contains(activeClass)).toBe(true);
    });

    it.each([
      { branch: acceptedBranch, label: 'Angenommen', tone: 'success' },
      { branch: rejectedBranch, label: 'Abgelehnt', tone: 'danger' },
      { branch: creationBranch, label: 'Entscheidung ausstehend', tone: 'neutral' },
    ])('shows $label in German', ({ branch, label, tone }) => {
      render(
        <AmendmentWikiView
          {...baseProps({ current_process_run: { branches: [branch] } })}
          t={translateWithLanguage.bind(null, 'de')}
        />
      );

      expectResult('Ergebnis', label, tone);
    });
  });

  it('renders rich participation, targets, supporters, evaluation, clones, and virtual rows', () => {
    const props = baseProps({
      title: null,
      preamble: null,
      code: 'CODE',
      collaborator_count: null,
      clone_count: null,
      country: 'DE',
      region: 'BE',
      post_code: '10115',
      city: 'Berlin',
      street: 'Street',
      house_number: '1',
      latitude: 1,
      longitude: 2,
      location_kind: 'address',
      location_place_id: 'place',
      location_boundary_source: 'source',
      location_geometry: { type: 'Point' },
      location_bounds: [1, 2],
      youtube: 'https://video.example/embed',
      amendment_hashtags: [
        { hashtag: { tag: 'valid' } },
        { hashtag: null },
        { hashtag: { tag: null } },
      ],
    });
    render(
      <AmendmentWikiView
        {...props}
        virtualizeParticipationDirectory
        targetCollaborator={{ name: null, imageURL: null }}
        targetGroup={{ name: null, image_url: null }}
        clonedFrom={{ id: 'source', title: 'Source amendment', image_url: null }}
        roles={[{ id: 'role-1', name: 'Editor' }, { name: 'invalid' }]}
        collaborators={[
          { id: 'hidden', status: 'hidden', user: { id: 'hidden-user' } },
          { id: 'no-user', status: 'active', user: null },
          {
            id: null,
            status: null,
            role: { id: 'role-direct', name: 'Direct' },
            user: { id: 'user-direct', name: null, handle: 'direct', email: null, avatar: null },
          },
          {
            id: 'fallback-role',
            status: 'active',
            role: null,
            role_id: 'role-1',
            user: { id: 'user-role', name: 'Role user', handle: null, email: 'a@b', avatar: 'a' },
          },
        ]}
        collaboration={{ ...props.collaboration, collaboratorCount: 7 }}
        subscriberCount={2}
        clones={[
          {
            id: 'clone-rich',
            title: 'Rich clone',
            preamble: 'Clone preamble',
            code: 'CLONE',
            created_at: 1,
            current_process_run: {
              branches: [
                {
                  id: 'clone-branch',
                  editing_mode: 'view',
                  status: 'scheduled',
                  created_at: 1,
                  step_runs: [],
                },
              ],
            },
          },
          {
            id: 'clone-sparse',
            title: 'Sparse clone',
            preamble: null,
            code: null,
            created_at: null,
            current_process_run: null,
          },
        ]}
        supporterDirectoryItems={[
          {
            groupId: 'support-1',
            name: null,
            locationLabel: 'Berlin',
            memberCount: 2,
            supportStatus: 'accepted',
          },
          {
            groupId: 'support-2',
            name: 'Support Two',
            locationLabel: 'features.amendments.wiki.locationNotSet',
            memberCount: 3,
            supportStatus: 'pending',
          },
        ]}
        supportingGroupCount={2}
        totalSupportingMembers={5}
        hasImplementationEvaluation
        implementationDisplayStatus="Displayed"
        implementationStatus="implemented"
        evaluationModeLabel="Mode"
        evaluationConfigurationSummary="Config"
        evaluationDueDateLabel={null}
        evaluationVoteOutcomeLabel={null}
        evaluationEvent={{ id: 'event', title: null }}
        evaluationAgendaItem={{ id: 'agenda', title: null }}
      />
    );

    expect(screen.getAllByTestId('supporter-card')).toHaveLength(2);
    expect(screen.getByText('Rich clone')).toBeTruthy();
    expect(screen.getByText('Displayed')).toBeTruthy();
    const directoryProps = (directoryMock.mock.calls.at(-1) as any)?.[0];
    expect(directoryProps.items).toHaveLength(2);
    expect(directoryProps.roles).toHaveLength(1);
    const virtual = directoryProps.virtualSource;
    expect(
      virtual.getPageQuery({ limit: 10, start: null, dir: 'next', settled: true })
    ).toBeTruthy();
    expect(
      virtual.getPageQuery({ limit: 10, start: null, dir: 'next', settled: false })
    ).toBeTruthy();
    expect(virtual.getSingleQuery({ id: 'collaborator', settled: true })).toBeTruthy();
    expect(virtual.getSingleQuery({ id: 'collaborator', settled: false })).toBeTruthy();
    expect(virtual.getRowKey({ id: 'row' })).toBe('row');
    expect(
      virtual.mapRow({
        id: 'virtual-direct',
        user_id: 'fallback-user',
        user: null,
        role: { id: 'role-direct', name: 'Direct' },
        status: null,
      })
    ).toMatchObject({ id: 'virtual-direct', userId: 'fallback-user' });
    expect(
      virtual.mapRow({
        id: 'virtual-fallback',
        user_id: 'user-role',
        user: { id: 'user-role', handle: null, email: null, avatar: null },
        role: null,
        role_id: 'role-1',
        status: 'active',
      }).roles
    ).toHaveLength(1);
  });

  it('renders null collection, share-copy, role, hashtag, and evaluation fallbacks', () => {
    render(
      <AmendmentWikiView
        {...baseProps({
          preamble: null,
          code: null,
          amendment_hashtags: undefined,
        })}
        roles={null}
        collaborators={null}
        hasImplementationEvaluation
        implementationDisplayStatus={null}
        implementationStatus={null}
        evaluationEvent={null}
        evaluationAgendaItem={null}
        virtualizeParticipationDirectory
      />
    );
    const directoryProps = (directoryMock.mock.calls.at(-1) as any)?.[0];
    expect(directoryProps.items).toEqual([]);
    expect(directoryProps.roles).toEqual([]);
    expect(
      directoryProps.virtualSource.mapRow({
        id: 'no-role',
        user_id: 'user',
        user: { id: 'user' },
        role: null,
        role_id: null,
        status: null,
      }).roles
    ).toEqual([]);

    cleanup();
    render(
      <AmendmentWikiView
        {...baseProps()}
        collaborators={[
          {
            id: 'no-role',
            status: 'active',
            role: null,
            role_id: null,
            user: { id: 'user', handle: null, email: null, avatar: null },
          },
        ]}
        hasImplementationEvaluation
        implementationDisplayStatus={null}
        implementationStatus={null}
        evaluationEvent={{ id: 'event', title: 'Event' }}
        evaluationAgendaItem={null}
      />
    );
    expect((directoryMock.mock.calls.at(-1) as any)?.[0].items[0].roles).toEqual([]);
  });
});

vi.mock('@/features/shared/ui/navigation/FavoriteButton', () => ({ FavoriteButton: () => null }));
