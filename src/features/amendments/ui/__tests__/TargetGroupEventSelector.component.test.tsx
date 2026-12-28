// @vitest-environment jsdom

import type { MouseEventHandler, ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  TargetGroupEventDisplay,
  TargetGroupEventSelector,
} from '@/features/amendments/ui/TargetGroupEventSelector';
import { Button } from '@/features/shared/ui/ui/button';
import { APP_TUTORIAL_ACTION_EVENT } from '@/features/app-tutorial/events';
import { useLanguageStore } from '@/features/shared/global-state/language.store';

const amendmentGroups = [
  {
    id: 'group-start',
    name: 'Budget Circle',
    description: 'Start group',
    member_count: 12,
    event_count: 2,
    amendment_count: 1,
  },
  {
    id: 'group-mid',
    name: 'Regional Council',
    description: 'Mid group',
    member_count: 8,
    event_count: 1,
    amendment_count: 0,
  },
  {
    id: 'group-target',
    name: 'Parliament',
    description: 'Target group',
    member_count: 5,
    event_count: 1,
    amendment_count: 0,
  },
];

const amendmentMemberships = [
  {
    id: 'membership-1',
    status: 'active',
    user: { id: 'user-1' },
    group: { id: 'group-start' },
    membership_roles: [],
  },
];

const amendmentRelationships = [
  {
    id: 'rel-start-mid',
    connection_id: 'connection-start-mid',
    grant_id: 'grant-start-mid',
    group_id: 'group-start',
    related_group_id: 'group-mid',
    relationship_type: 'child',
    connection_type: 'hierarchy',
    parent_group_id: 'group-mid',
    child_group_id: 'group-start',
    with_right: 'amendmentRight',
    status: 'active',
    initiator_group_id: null,
    created_at: Date.now(),
    member_source_group_id: null,
    member_target_group_id: null,
    membership_mode: 'none',
    required_source_role_id: null,
    eligible_origin_group_ids: [],
    group: { id: 'group-start', name: 'Budget Circle' },
    related_group: { id: 'group-mid', name: 'Regional Council' },
  },
  {
    id: 'rel-mid-target',
    connection_id: 'connection-mid-target',
    grant_id: 'grant-mid-target',
    group_id: 'group-mid',
    related_group_id: 'group-target',
    relationship_type: 'child',
    connection_type: 'hierarchy',
    parent_group_id: 'group-target',
    child_group_id: 'group-mid',
    with_right: 'amendmentRight',
    status: 'active',
    initiator_group_id: null,
    created_at: Date.now(),
    member_source_group_id: null,
    member_target_group_id: null,
    membership_mode: 'none',
    required_source_role_id: null,
    eligible_origin_group_ids: [],
    group: { id: 'group-mid', name: 'Regional Council' },
    related_group: { id: 'group-target', name: 'Parliament' },
  },
] as never[];

let amendmentWorkflows: Record<string, unknown>[] = [];
const amendmentEvents: Record<string, unknown>[] = [
  {
    id: 'event-start',
    title: 'Budget Assembly',
    start_date: Date.now() + 60 * 60 * 1000,
    end_date: Date.now() + 2 * 60 * 60 * 1000,
    location_name: 'Town Hall',
    participant_count: 25,
    group_id: 'group-start',
    group: { id: 'group-start' },
  },
];

vi.mock('@/zero/network/useWorkflowState', () => ({
  useWorkflowState: () => ({
    allWorkflows: amendmentWorkflows,
  }),
}));

vi.mock('@/zero/amendments/useAmendmentState', () => ({
  useAmendmentState: () => ({
    allGroups: amendmentGroups,
    allGroupRelationships: amendmentRelationships,
    allGroupMemberships: amendmentMemberships,
    allEvents: amendmentEvents,
  }),
}));

vi.mock('@/features/timeline/ui/cards/GroupTimelineCard', () => ({
  GroupTimelineCard: ({ group, className }: { group: { name: string }; className?: string }) => (
    <div data-testid="target-group-card" data-card-class={className ?? ''}>
      {group.name}
    </div>
  ),
}));

vi.mock('@/features/timeline/ui/cards/EventTimelineCard', () => ({
  EventTimelineCard: ({ event, className }: { event: { title: string }; className?: string }) => (
    <div data-testid="target-event-card" data-card-class={className ?? ''}>
      {event.title}
    </div>
  ),
}));

vi.mock('@/features/network/ui/UserNetworkFlow', () => ({
  UserNetworkFlow: ({
    onGroupClick,
  }: {
    onGroupClick?: (groupId: string, groupData: { id: string; name: string }) => void;
  }) => (
    <Button
      type="button"
      onClick={() => onGroupClick?.('group-start', { id: 'group-start', name: 'Budget Circle' })}
    >
      Select graph start
    </Button>
  ),
}));

vi.mock('@/features/network/ui/GroupNetworkFlow', () => ({
  GroupNetworkFlow: ({
    groupId,
    onGroupClick,
  }: {
    groupId: string;
    onGroupClick?: (groupId: string, groupData: { id: string; name: string }) => void;
  }) => (
    <div>
      <div>{`Rooted graph: ${groupId}`}</div>
      <Button
        type="button"
        onClick={() => onGroupClick?.('group-mid', { id: 'group-mid', name: 'Regional Council' })}
      >
        Select graph target mid
      </Button>
      <Button
        type="button"
        onClick={() => onGroupClick?.('group-target', { id: 'group-target', name: 'Parliament' })}
      >
        Select graph target final
      </Button>
    </div>
  ),
}));

vi.mock('@tanstack/react-router', () => ({
  Link: ({
    children,
    onClick,
    className,
  }: {
    children: ReactNode;
    onClick?: MouseEventHandler<HTMLAnchorElement>;
    className?: string;
  }) => (
    <a href="#" onClick={onClick} className={className}>
      {children}
    </a>
  ),
}));

afterEach(() => {
  cleanup();
});

beforeEach(() => {
  useLanguageStore.setState({ language: 'en' });
});

function hasButtonText(text: string) {
  return screen
    .getAllByRole('button')
    .some(element => element.textContent?.replace(/\s+/g, ' ').includes(text));
}

describe('TargetGroupEventSelector', () => {
  it('marks create-flow target summary cards as no-spotlight entity cards', () => {
    render(
      <TargetGroupEventDisplay
        groupData={{
          id: 'group-target',
          name: 'Parliament',
          description: 'Target group',
          member_count: 5,
          event_count: 1,
          amendment_count: 0,
        }}
        eventData={{
          id: 'event-target',
          title: 'Assembly',
          start_date: Date.now(),
          participant_count: 12,
        }}
      />
    );

    expect(screen.getByTestId('target-group-card').getAttribute('data-card-class')).toContain(
      'entity-search-card-no-spotlight'
    );
    expect(screen.getByTestId('target-event-card').getAttribute('data-card-class')).toContain(
      'entity-search-card-no-spotlight'
    );
  });

  it('uses localized fixture labels while reporting stable process group ids', async () => {
    const sourceGroup = amendmentGroups[0] as (typeof amendmentGroups)[number] & {
      tutorial_run_id?: string;
    };
    const targetGroup = amendmentGroups[2] as (typeof amendmentGroups)[number] & {
      tutorial_run_id?: string;
    };
    const originalSource = {
      name: sourceGroup.name,
      description: sourceGroup.description,
    };
    const originalTarget = {
      name: targetGroup.name,
      description: targetGroup.description,
    };
    const evidence: unknown[] = [];
    const listener = (event: Event) => {
      evidence.push((event as CustomEvent).detail);
    };

    sourceGroup.name = 'Initiative Klimafitte Euckenstraße';
    sourceGroup.description =
      'Gemeinsam gestalten wir die Euckenstraße klimaresilient, sicher und lebenswert.';
    sourceGroup.tutorial_run_id = 'tutorial-run';
    targetGroup.name = 'Münchner Klimarat';
    targetGroup.description = 'Transparente, vernetzte Klimapolitik für München.';
    targetGroup.tutorial_run_id = 'tutorial-run';
    useLanguageStore.setState({ language: 'en' });
    window.addEventListener(APP_TUTORIAL_ACTION_EVENT, listener);

    try {
      render(
        <TargetGroupEventSelector
          userId="user-1"
          onSelect={vi.fn()}
          allowGroupWithoutEvent
          disablePortal
          layoutScope="amendment-process-start"
        />
      );

      const sourceSearch = await screen.findByPlaceholderText('Select start group...');
      fireEvent.focus(sourceSearch);
      fireEvent.change(sourceSearch, {
        target: { value: 'Climate-Friendly Euckenstraße Initiative' },
      });
      fireEvent.keyDown(sourceSearch, { key: 'Enter' });

      const targetSearch = await screen.findByPlaceholderText('Find target group...');
      fireEvent.focus(targetSearch);
      fireEvent.change(targetSearch, { target: { value: 'Munich Climate Council' } });
      fireEvent.keyDown(targetSearch, { key: 'Enter' });

      await waitFor(() =>
        expect(evidence).toEqual([
          {
            type: 'entity-selection',
            entityId: 'group-start',
          },
          {
            type: 'entity-selection',
            entityId: 'group-target',
          },
        ])
      );

      act(() => {
        useLanguageStore.setState({ language: 'de' });
      });
      await waitFor(() =>
        expect(
          screen.getByRole('button', {
            name: 'Initiative Klimafitte Euckenstraße entfernen',
          })
        ).toBeTruthy()
      );
      expect(screen.getByRole('button', { name: 'Münchner Klimarat entfernen' })).toBeTruthy();
    } finally {
      window.removeEventListener(APP_TUTORIAL_ACTION_EVENT, listener);
      sourceGroup.name = originalSource.name;
      sourceGroup.description = originalSource.description;
      targetGroup.name = originalTarget.name;
      targetGroup.description = originalTarget.description;
      delete sourceGroup.tutorial_run_id;
      delete targetGroup.tutorial_run_id;
    }
  });

  it('keeps the selected start group when choosing a target from dropdown', async () => {
    const onSelect = vi.fn();

    render(
      <TargetGroupEventSelector
        userId="user-1"
        onSelect={onSelect}
        allowGroupWithoutEvent
        disablePortal
      />
    );

    const targetSearchInput = await screen.findByPlaceholderText('Find target group...');
    fireEvent.focus(targetSearchInput);
    fireEvent.change(targetSearchInput, { target: { value: 'Region' } });

    await waitFor(() => expect(hasButtonText('Regional Council')).toBe(true));
    fireEvent.keyDown(targetSearchInput, { key: 'Enter' });

    await waitFor(() =>
      expect(onSelect).toHaveBeenCalledWith(
        expect.objectContaining({
          sourceGroupId: 'group-start',
          groupId: 'group-mid',
        })
      )
    );

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Remove Budget Circle' })).toBeTruthy()
    );
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Remove Regional Council' })).toBeTruthy()
    );
    expect(screen.getByText('Target event')).toBeTruthy();
  });

  it('keeps the target search open when workflow results arrive', async () => {
    const onSelect = vi.fn();
    const renderSelector = () => (
      <TargetGroupEventSelector
        userId="user-1"
        onSelect={onSelect}
        allowGroupWithoutEvent
        disablePortal
      />
    );
    const { rerender } = render(renderSelector());
    const search = await screen.findByPlaceholderText('Find target group...');
    act(() => search.focus());
    fireEvent.change(search, { target: { value: 'Region' } });
    await waitFor(() => expect(hasButtonText('Regional Council')).toBe(true));
    expect(screen.queryByRole('tab', { name: 'Workflow' })).toBeNull();

    const previousWorkflows = amendmentWorkflows;
    amendmentWorkflows = [{ id: 'new-workflow', name: 'Regional Workflow', group_id: 'group-mid' }];
    try {
      rerender(renderSelector());
      expect(screen.getByRole('tab', { name: 'Workflow' })).toBeTruthy();
      expect(screen.getByPlaceholderText('Find target group...')).toBe(search);
      expect((search as HTMLInputElement).value).toBe('Region');
      expect(document.activeElement).toBe(search);
      expect(hasButtonText('Regional Council')).toBe(true);

      fireEvent.keyDown(search, { key: 'Enter' });
      await waitFor(() =>
        expect(onSelect).toHaveBeenCalledWith(
          expect.objectContaining({ sourceGroupId: 'group-start', groupId: 'group-mid' })
        )
      );
    } finally {
      amendmentWorkflows = previousWorkflows;
    }
  });

  it('shows only amendment-right targets reachable from the selected start group', async () => {
    render(
      <TargetGroupEventSelector
        userId="user-1"
        onSelect={vi.fn()}
        allowGroupWithoutEvent
        disablePortal
      />
    );

    const targetSearchInput = await screen.findByPlaceholderText('Find target group...');

    fireEvent.focus(targetSearchInput);
    fireEvent.change(targetSearchInput, { target: { value: 'Region' } });
    await waitFor(() => expect(hasButtonText('Regional Council')).toBe(true));

    fireEvent.change(targetSearchInput, { target: { value: 'Parlia' } });
    await waitFor(() => expect(hasButtonText('Parliament')).toBe(true));

    fireEvent.change(targetSearchInput, { target: { value: 'Budget' } });
    await waitFor(() => expect(hasButtonText('Budget Circle')).toBe(false));
  });

  it('previews Event Suggestions for the automatic event when the start group is also the target', async () => {
    const onSelect = vi.fn();

    render(
      <TargetGroupEventSelector
        userId="user-1"
        onSelect={onSelect}
        allowGroupWithoutEvent
        allowSourceGroupAsTarget
        disablePortal
        layoutScope="create-amendment"
      />
    );

    const targetSearchInput = await screen.findByPlaceholderText('Find target group...');

    fireEvent.focus(targetSearchInput);
    fireEvent.change(targetSearchInput, { target: { value: 'Budget' } });

    await waitFor(() => expect(hasButtonText('Budget Circle')).toBe(true));
    fireEvent.keyDown(targetSearchInput, { key: 'Enter' });

    await waitFor(() =>
      expect(onSelect).toHaveBeenCalledWith(
        expect.objectContaining({
          sourceGroupId: 'group-start',
          groupId: 'group-start',
          eventId: 'event-start',
          willEnterEventSuggestionsOnCreate: true,
          pathWithEvents: [
            expect.objectContaining({
              groupId: 'group-start',
            }),
          ],
        })
      )
    );
  });

  it('does not offer reverse targets when the selected start group is the final scope', async () => {
    amendmentMemberships.push({
      id: 'membership-target',
      status: 'active',
      user: { id: 'user-1' },
      group: { id: 'group-target' },
      membership_roles: [],
    });

    try {
      render(
        <TargetGroupEventSelector
          userId="user-1"
          onSelect={vi.fn()}
          allowGroupWithoutEvent
          allowSourceGroupAsTarget
          disablePortal
          selectedSourceGroupId="group-target"
        />
      );

      const targetSearchInput = await screen.findByPlaceholderText('Find target group...');

      fireEvent.focus(targetSearchInput);
      fireEvent.change(targetSearchInput, { target: { value: 'Region' } });
      await waitFor(() => expect(hasButtonText('Regional Council')).toBe(false));

      fireEvent.change(targetSearchInput, { target: { value: 'Budget' } });
      await waitFor(() => expect(hasButtonText('Budget Circle')).toBe(false));

      fireEvent.change(targetSearchInput, { target: { value: 'Parlia' } });
      await waitFor(() => expect(hasButtonText('Parliament')).toBe(true));
    } finally {
      amendmentMemberships.pop();
    }
  });

  it('selects the start group from the graph, reroots, and keeps the target typeahead in sync', async () => {
    const onSelect = vi.fn();
    amendmentMemberships.push({
      id: 'membership-2',
      status: 'active',
      user: { id: 'user-1' },
      group: { id: 'group-mid' },
      membership_roles: [],
    });

    try {
      render(
        <TargetGroupEventSelector
          userId="user-1"
          onSelect={onSelect}
          allowGroupWithoutEvent
          disablePortal
        />
      );

      fireEvent.click(screen.getByRole('button', { name: 'Select graph start' }));

      await waitFor(() => expect(screen.getByText('Rooted graph: group-start')).toBeTruthy());

      fireEvent.click(screen.getByRole('button', { name: 'Select graph target mid' }));

      await waitFor(() =>
        expect(onSelect).toHaveBeenCalledWith(
          expect.objectContaining({
            sourceGroupId: 'group-start',
            groupId: 'group-mid',
          })
        )
      );

      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Remove Regional Council' })).toBeTruthy()
      );
      expect(screen.getByText('Rooted graph: group-start')).toBeTruthy();
    } finally {
      amendmentMemberships.pop();
    }
  });

  it('derives the final target group from the selected workflow instead of asking for a manual target', async () => {
    amendmentWorkflows.push({
      id: 'workflow-reading',
      group_id: 'group-target',
      start_group_id: 'group-mid',
      status: 'active',
      name: 'Reading Workflow',
      group: { id: 'group-target', name: 'Parliament' },
      steps: [
        {
          id: 'workflow-step-final',
          group_id: 'group-target',
          label: '2. Lesung',
          order_index: 0,
          step_kind: 'group_vote',
          selection_mode: 'default_target_workflow',
          merge_strategy: null,
          event_rule: null,
          auto_task_on_missing_event: true,
          target_workflow_id: null,
          group: { id: 'group-target', name: 'Parliament' },
        },
      ],
    });

    try {
      const onSelect = vi.fn();

      render(
        <TargetGroupEventSelector
          userId="user-1"
          onSelect={onSelect}
          allowGroupWithoutEvent
          disablePortal
          selectedPathMode="workflow"
          selectedWorkflowId="workflow-reading"
        />
      );

      await waitFor(() => expect(screen.queryByPlaceholderText('Find target group...')).toBeNull());
      await waitFor(() => expect(screen.getByText('Derived target group')).toBeTruthy());
      await waitFor(() =>
        expect(onSelect).toHaveBeenCalledWith(
          expect.objectContaining({
            groupId: 'group-target',
            pathMode: 'workflow',
            workflowId: 'workflow-reading',
          })
        )
      );
    } finally {
      amendmentWorkflows.length = 0;
    }
  });

  it('hides start groups that already have a branch when adding another path', async () => {
    const onSelect = vi.fn();
    amendmentMemberships.push({
      id: 'membership-2',
      status: 'active',
      user: { id: 'user-1' },
      group: { id: 'group-mid' },
      membership_roles: [],
    });

    try {
      render(
        <TargetGroupEventSelector
          userId="user-1"
          onSelect={onSelect}
          allowGroupWithoutEvent
          disablePortal
          excludedSourceGroupIds={['group-start']}
        />
      );

      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Remove Regional Council' })).toBeTruthy()
      );
      expect(screen.queryByRole('button', { name: 'Remove Budget Circle' })).toBeNull();
    } finally {
      amendmentMemberships.pop();
    }
  });

  it('locks the target to the existing process run when adding another path', async () => {
    const onSelect = vi.fn();

    render(
      <TargetGroupEventSelector
        userId="user-1"
        onSelect={onSelect}
        allowGroupWithoutEvent
        disablePortal
        fixedTargetGroupId="group-target"
        lockTargetSelection
        selectedGroupId="group-target"
      />
    );

    await waitFor(() => expect(screen.queryByPlaceholderText('Find target group...')).toBeNull());
    expect(screen.getByText(/^(Fixe Zielgruppe|Fixed target group)$/)).toBeTruthy();
    expect(screen.getAllByText('Parliament').length).toBeGreaterThan(0);

    await waitFor(() =>
      expect(onSelect).toHaveBeenCalledWith(
        expect.objectContaining({
          sourceGroupId: 'group-start',
          groupId: 'group-target',
        })
      )
    );
  });

  it('ignores target events whose amendment deadline has expired', async () => {
    const now = Date.now();
    amendmentEvents.push(
      {
        id: 'event-expired-target',
        title: 'Expired target assembly',
        start_date: now + 60 * 60 * 1000,
        end_date: now + 2 * 60 * 60 * 1000,
        amendment_deadline: now - 1,
        location_name: 'Old Hall',
        participant_count: 10,
        group_id: 'group-target',
        group: { id: 'group-target' },
      },
      {
        id: 'event-open-target',
        title: 'Open target assembly',
        start_date: now + 3 * 60 * 60 * 1000,
        end_date: now + 4 * 60 * 60 * 1000,
        amendment_deadline: null,
        location_name: 'New Hall',
        participant_count: 20,
        group_id: 'group-target',
        group: { id: 'group-target' },
      }
    );

    try {
      const onSelect = vi.fn();

      render(
        <TargetGroupEventSelector
          userId="user-1"
          onSelect={onSelect}
          allowGroupWithoutEvent
          disablePortal
        />
      );

      fireEvent.click(await screen.findByRole('button', { name: 'Select graph target final' }));

      await waitFor(() =>
        expect(onSelect).toHaveBeenCalledWith(
          expect.objectContaining({
            groupId: 'group-target',
            eventId: 'event-open-target',
          })
        )
      );
      expect(onSelect).not.toHaveBeenCalledWith(
        expect.objectContaining({
          eventId: 'event-expired-target',
        })
      );

      await waitFor(() =>
        expect(
          screen.getAllByRole('button', { name: 'Remove Open target assembly' }).length
        ).toBeGreaterThan(0)
      );
      expect(
        screen.queryAllByRole('button', { name: 'Remove Expired target assembly' })
      ).toHaveLength(0);
    } finally {
      amendmentEvents.splice(-2, 2);
    }
  });
});
