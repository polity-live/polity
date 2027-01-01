/* @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Route as NetworkRoute } from '../../../routes/_authed/group/$id/network';
import { Route as RelationshipsRoute } from '../../../routes/_authed/group/$id/relationships';

function missingRouteComponent(routeName: string) {
  return () => {
    throw new Error(`${routeName} route component is missing.`);
  };
}

const GroupNetworkPage = NetworkRoute.options.component ?? missingRouteComponent('Group network');
const GroupRelationshipsPage =
  RelationshipsRoute.options.component ?? missingRouteComponent('Group relationships');

const useNetworkPageMock = vi.fn();
const usePermissionsMock = vi.fn();
const navigateMock = vi.fn();

vi.mock('@tanstack/react-router', async importOriginal => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
}));

vi.mock('@/features/network/hooks/useNetworkPage', () => ({
  useNetworkPage: (...args: unknown[]) => useNetworkPageMock(...args),
}));

vi.mock('@/zero/rbac', () => ({
  usePermissions: (...args: unknown[]) => usePermissionsMock(...args),
}));

vi.mock('@/zero/rbac/usePermissions', () => ({
  usePermissions: (...args: unknown[]) => usePermissionsMock(...args),
}));

vi.mock('@/features/network/ui/NetworkTabs', () => ({
  NetworkTabs: ({
    activeTab,
    onTabChange,
    showManageNetworkTab,
    showManageWorkflowsTab,
    currentNetworkContent,
    manageNetworkContent,
    manageWorkflowsContent,
  }: {
    activeTab: string;
    onTabChange: (tab: 'manage-workflows') => void;
    showManageNetworkTab: boolean;
    showManageWorkflowsTab: boolean;
    currentNetworkContent: ReactNode;
    manageNetworkContent: ReactNode;
    manageWorkflowsContent: ReactNode;
  }) => (
    <div
      data-testid="network-tabs"
      data-active-tab={activeTab}
      data-show-manage={String(showManageNetworkTab)}
      data-show-manage-workflows={String(showManageWorkflowsTab)}
    >
      <button type="button" onClick={() => onTabChange('manage-workflows')}>
        Manage workflows
      </button>
      <div data-testid="current-network-content">{currentNetworkContent}</div>
      <div data-testid="manage-network-content">{manageNetworkContent}</div>
      <div data-testid="manage-workflows-content">{manageWorkflowsContent}</div>
    </div>
  ),
}));

vi.mock('@/features/network/ui/ManageNetworkTab', () => ({
  ManageNetworkTab: ({ canManageRelationships }: { canManageRelationships: boolean }) => (
    <div data-testid="manage-network-tab" data-can-manage={String(canManageRelationships)} />
  ),
}));

vi.mock('@/features/network/ui/ManageWorkflowsTab', () => ({
  ManageWorkflowsTab: ({
    canManageWorkflows,
    incomingRequests,
  }: {
    canManageWorkflows: boolean;
    incomingRequests: { id: string }[];
  }) => (
    <div
      data-testid="manage-workflows-tab"
      data-can-manage={String(canManageWorkflows)}
      data-incoming={incomingRequests.map(workflow => workflow.id).join(',')}
    />
  ),
}));

vi.mock('@/features/network/ui/CurrentNetworkTab', () => ({
  CurrentNetworkTab: () => <div data-testid="current-network-tab" />,
}));

vi.mock('@/features/network/ui/NetworkViewportPanel', () => ({
  NetworkViewportPanel: ({ children }: { children: ReactNode }) => (
    <div data-testid="network-viewport-panel">{children}</div>
  ),
}));

vi.mock('@/features/auth/ui/AccessDenied', () => ({
  AccessDenied: () => <div data-testid="access-denied" />,
}));

vi.mock('@/features/shared/ui/feedback', async importOriginal => ({
  ...(await importOriginal<typeof import('@/features/shared/ui/feedback')>()),
  PageSkeleton: () => <div data-testid="page-skeleton" />,
}));

function createBaseNetworkPageState() {
  return {
    activeTab: 'manage-network',
    setActiveTab: vi.fn(),
    groupName: 'Current Group',
    group: {
      group_type: 'base',
      sibling_membership_mode: null,
    },
    searchQuery: '',
    setSearchQuery: vi.fn(),
    directionFilter: 'all',
    setDirectionFilter: vi.fn(),
    manageRightFilter: new Set(['informationRight']),
    toggleManageRightFilter: vi.fn(),
    filteredIncoming: [],
    filteredOutgoing: [],
    filteredRelationships: [],
    allRelationships: [],
    handleAcceptRequest: vi.fn(),
    handleRejectRequest: vi.fn(),
    handleDeleteRelationship: vi.fn(),
    isWorkflowEditorOpen: false,
    workflowsLoading: false,
    editingWorkflow: null,
    workflowIncomingRequests: [],
    workflowAcceptedPendingRequests: [],
    workflowOutgoingRequests: [],
    workflowActiveRelevant: [],
    workflowDraftStartGroupId: '',
    setWorkflowDraftStartGroupId: vi.fn(),
    workflowDraftName: '',
    setWorkflowDraftName: vi.fn(),
    workflowDraftDescription: '',
    setWorkflowDraftDescription: vi.fn(),
    workflowDraftIsDefaultEntry: false,
    setWorkflowDraftIsDefaultEntry: vi.fn(),
    workflowDraftSteps: [],
    availableWorkflows: [],
    availableGroups: [],
    openNewWorkflow: vi.fn(),
    openEditWorkflow: vi.fn(),
    closeWorkflowEditor: vi.fn(),
    addWorkflowStep: vi.fn(),
    updateWorkflowStepDraft: vi.fn(),
    removeWorkflowStep: vi.fn(),
    moveWorkflowStep: vi.fn(),
    handleSaveWorkflow: vi.fn(),
    handleDeleteWorkflow: vi.fn(),
    handleApproveWorkflowApproval: vi.fn(),
    handleRejectWorkflowApproval: vi.fn(),
  };
}

function createPermissions(options?: {
  canManage?: boolean;
  canView?: boolean;
  isMember?: boolean;
  isLoading?: boolean;
}) {
  return {
    canManage: () => options?.canManage ?? false,
    canView: () => options?.canView ?? false,
    isMember: () => options?.isMember ?? true,
    isLoading: options?.isLoading ?? false,
  };
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

beforeEach(() => {
  vi.spyOn(NetworkRoute, 'useSearch').mockReturnValue({ tab: undefined } as never);
  vi.spyOn(NetworkRoute, 'useNavigate').mockReturnValue(navigateMock as never);
});

describe('group relationship routes', () => {
  it('takes the active network tab from the URL and updates it on navigation', () => {
    vi.spyOn(NetworkRoute, 'useParams').mockReturnValue({ id: 'group-1' } as never);
    vi.spyOn(NetworkRoute, 'useSearch').mockReturnValue({ tab: 'manage-network' } as never);
    useNetworkPageMock.mockReturnValue(createBaseNetworkPageState());
    usePermissionsMock.mockReturnValue(
      createPermissions({
        canManage: true,
        canView: true,
        isMember: true,
      })
    );

    render(<GroupNetworkPage />);

    expect(useNetworkPageMock).toHaveBeenCalledWith('group-1');
    expect(screen.getByTestId('network-tabs').getAttribute('data-active-tab')).toBe(
      'manage-network'
    );

    fireEvent.click(screen.getByRole('button', { name: 'Manage workflows' }));
    expect(navigateMock).toHaveBeenCalledWith({ search: expect.any(Function), replace: true });
    expect(navigateMock.mock.lastCall?.[0].search({ workflowId: 'workflow-1' })).toEqual({
      workflowId: 'workflow-1',
      tab: 'manage-workflows',
    });
  });

  it('shows the manage-network tab for users with view but without manage rights', () => {
    vi.spyOn(NetworkRoute, 'useParams').mockReturnValue({ id: 'group-1' } as never);
    vi.spyOn(NetworkRoute, 'useSearch').mockReturnValue({ tab: 'manage-network' } as never);
    useNetworkPageMock.mockReturnValue(createBaseNetworkPageState());
    usePermissionsMock.mockReturnValue(
      createPermissions({
        canManage: false,
        canView: true,
        isMember: true,
      })
    );

    render(<GroupNetworkPage />);

    expect(screen.getByTestId('network-tabs').getAttribute('data-show-manage')).toBe('true');
    expect(screen.getByTestId('network-tabs').getAttribute('data-show-manage-workflows')).toBe(
      'true'
    );
    expect(screen.getByTestId('network-tabs').getAttribute('data-active-tab')).toBe(
      'manage-network'
    );
    expect(screen.getByTestId('manage-network-tab').getAttribute('data-can-manage')).toBe('false');
    expect(screen.getByTestId('manage-workflows-tab').getAttribute('data-can-manage')).toBe(
      'false'
    );
  });

  it('opens the workflow tab directly for a focused workflow without a tab parameter', () => {
    vi.spyOn(NetworkRoute, 'useParams').mockReturnValue({ id: 'group-1' } as never);
    vi.spyOn(NetworkRoute, 'useSearch').mockReturnValue({
      workflowId: 'workflow-2',
    } as never);
    useNetworkPageMock.mockReturnValue({
      ...createBaseNetworkPageState(),
      activeTab: 'manage-workflows',
      workflowsLoading: true,
      workflowIncomingRequests: [{ id: 'workflow-1' }, { id: 'workflow-2' }],
    });
    usePermissionsMock.mockReturnValue(
      createPermissions({ canManage: true, canView: true, isMember: true })
    );

    render(<GroupNetworkPage />);

    expect(screen.getByTestId('network-tabs').getAttribute('data-active-tab')).toBe(
      'manage-workflows'
    );
    expect(screen.getByTestId('manage-workflows-tab').getAttribute('data-incoming')).toBe(
      'workflow-2'
    );
    expect(screen.getByRole('link', { name: /show all workflows/i })).toBeDefined();
  });

  it('shows loading and unavailable states for a workflow link before opening the full list', () => {
    vi.spyOn(NetworkRoute, 'useParams').mockReturnValue({ id: 'group-1' } as never);
    vi.spyOn(NetworkRoute, 'useSearch').mockReturnValue({
      tab: 'manage-workflows',
      workflowId: 'removed',
    } as never);
    usePermissionsMock.mockReturnValue(createPermissions({ canView: true }));
    const state = {
      ...createBaseNetworkPageState(),
      workflowIncomingRequests: [{ id: 'workflow-1' }],
    };
    useNetworkPageMock.mockReturnValue({ ...state, workflowsLoading: true });

    const { rerender } = render(<GroupNetworkPage />);
    expect(screen.getByRole('status').textContent).toContain('Loading workflow');
    expect(screen.queryByTestId('manage-workflows-tab')).toBeNull();
    expect(screen.getByRole('link', { name: /show all workflows/i })).toBeDefined();

    useNetworkPageMock.mockReturnValue(state);
    rerender(<GroupNetworkPage />);
    expect(screen.getByRole('status').textContent).toContain('This workflow is unavailable.');
    expect(screen.queryByTestId('manage-workflows-tab')).toBeNull();
    expect(screen.getByRole('link', { name: /show all workflows/i })).toBeDefined();

    vi.spyOn(NetworkRoute, 'useSearch').mockReturnValue({ tab: 'manage-workflows' } as never);
    rerender(<GroupNetworkPage />);
    expect(screen.getByTestId('manage-workflows-tab').getAttribute('data-incoming')).toBe(
      'workflow-1'
    );
  });

  it('keeps the network page on the current tab when relationship view rights are missing', () => {
    vi.spyOn(NetworkRoute, 'useParams').mockReturnValue({ id: 'group-1' } as never);
    useNetworkPageMock.mockReturnValue(createBaseNetworkPageState());
    usePermissionsMock.mockReturnValue(
      createPermissions({
        canManage: false,
        canView: false,
        isMember: true,
      })
    );

    render(<GroupNetworkPage />);

    expect(screen.getByTestId('network-tabs').getAttribute('data-show-manage')).toBe('false');
    expect(screen.getByTestId('network-tabs').getAttribute('data-show-manage-workflows')).toBe(
      'false'
    );
    expect(screen.getByTestId('network-tabs').getAttribute('data-active-tab')).toBe(
      'current-network'
    );
    expect(screen.queryByTestId('manage-network-tab')).toBeNull();
    expect(screen.queryByTestId('manage-workflows-tab')).toBeNull();
  });

  it('hides the manage-network tab for non-members even when relationship view rights exist', () => {
    vi.spyOn(NetworkRoute, 'useParams').mockReturnValue({ id: 'group-1' } as never);
    useNetworkPageMock.mockReturnValue(createBaseNetworkPageState());
    usePermissionsMock.mockReturnValue(
      createPermissions({
        canManage: false,
        canView: true,
        isMember: false,
      })
    );

    render(<GroupNetworkPage />);

    expect(screen.getByTestId('network-tabs').getAttribute('data-show-manage')).toBe('false');
    expect(screen.getByTestId('network-tabs').getAttribute('data-show-manage-workflows')).toBe(
      'false'
    );
    expect(screen.getByTestId('network-tabs').getAttribute('data-active-tab')).toBe(
      'current-network'
    );
    expect(screen.queryByTestId('manage-network-tab')).toBeNull();
    expect(screen.queryByTestId('manage-workflows-tab')).toBeNull();
  });

  it('blocks the direct relationships route when relationship view rights are missing', () => {
    vi.spyOn(RelationshipsRoute, 'useParams').mockReturnValue({ id: 'group-1' } as never);
    useNetworkPageMock.mockReturnValue(createBaseNetworkPageState());
    usePermissionsMock.mockReturnValue(
      createPermissions({
        canManage: false,
        canView: false,
        isMember: true,
      })
    );

    render(<GroupRelationshipsPage />);

    expect(screen.queryByTestId('access-denied')).not.toBeNull();
    expect(screen.queryByTestId('manage-network-tab')).toBeNull();
  });

  it('blocks the direct relationships route for non-members even with relationship view rights', () => {
    vi.spyOn(RelationshipsRoute, 'useParams').mockReturnValue({ id: 'group-1' } as never);
    useNetworkPageMock.mockReturnValue(createBaseNetworkPageState());
    usePermissionsMock.mockReturnValue(
      createPermissions({
        canManage: false,
        canView: true,
        isMember: false,
      })
    );

    render(<GroupRelationshipsPage />);

    expect(screen.queryByTestId('access-denied')).not.toBeNull();
    expect(screen.queryByTestId('manage-network-tab')).toBeNull();
  });

  it('renders the direct relationships route in read-only mode for users with view rights only', () => {
    vi.spyOn(RelationshipsRoute, 'useParams').mockReturnValue({ id: 'group-1' } as never);
    useNetworkPageMock.mockReturnValue(createBaseNetworkPageState());
    usePermissionsMock.mockReturnValue(
      createPermissions({
        canManage: false,
        canView: true,
        isMember: true,
      })
    );

    render(<GroupRelationshipsPage />);

    expect(screen.getByTestId('manage-network-tab').getAttribute('data-can-manage')).toBe('false');
  });
});
