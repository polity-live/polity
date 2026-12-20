import { createFileRoute, Link } from '@tanstack/react-router';
import { z } from 'zod';
import { useNetworkPage } from '@/features/network/hooks/useNetworkPage';
import { NetworkTabs } from '@/features/network/ui/NetworkTabs';
import { CurrentNetworkTab } from '@/features/network/ui/CurrentNetworkTab';
import { ManageNetworkTab } from '@/features/network/ui/ManageNetworkTab';
import { ManageWorkflowsTab } from '@/features/network/ui/ManageWorkflowsTab';
import { NetworkViewportPanel } from '@/features/network/ui/NetworkViewportPanel';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { usePermissions } from '@/zero/rbac';

const networkSearchSchema = z.object({
  tab: z.enum(['current-network', 'manage-network', 'manage-workflows']).optional(),
  workflowId: z.string().uuid().optional(),
});

export const Route = createFileRoute('/_authed/group/$id/network')({
  validateSearch: networkSearchSchema,
  component: GroupNetworkPage,
});

function GroupNetworkPage() {
  const { t } = useTranslation();
  const { id: groupId } = Route.useParams();
  const { tab, workflowId } = Route.useSearch();
  const navigate = Route.useNavigate();
  const np = useNetworkPage(groupId);
  const { canManage, canView, isMember } = usePermissions({ groupId });
  const canAccessManageNetwork = isMember() && canView('groupRelationships');
  const canManageNetwork = isMember() && canManage('groupRelationships');
  const activeTab = canAccessManageNetwork ? (tab ?? 'current-network') : 'current-network';
  const workflowLists = [
    np.workflowIncomingRequests,
    np.workflowAcceptedPendingRequests,
    np.workflowOutgoingRequests,
    np.workflowActiveRelevant,
  ];
  const hasTargetWorkflow =
    workflowId && workflowLists.some(list => list?.some(workflow => workflow.id === workflowId));
  const focusWorkflow = <T extends { id: string }>(list: T[]) =>
    hasTargetWorkflow ? list.filter(workflow => workflow.id === workflowId) : list;

  return (
    <div className="space-y-4">
      <NetworkTabs
        activeTab={activeTab}
        onTabChange={nextTab => {
          if (canAccessManageNetwork) {
            void navigate({ search: previous => ({ ...previous, tab: nextTab }), replace: true });
          }
        }}
        showManageNetworkTab={canAccessManageNetwork}
        showManageWorkflowsTab={canAccessManageNetwork}
        currentNetworkContent={
          <NetworkViewportPanel className="flex min-h-0 flex-col">
            <CurrentNetworkTab groupId={groupId} />
          </NetworkViewportPanel>
        }
        manageNetworkContent={
          canAccessManageNetwork ? (
            <ManageNetworkTab
              virtualize
              canManageRelationships={canManageNetwork}
              groupId={groupId}
              groupName={np.groupName}
              currentGroupType={np.group?.group_type}
              currentGroupSiblingMembershipMode={np.group?.sibling_membership_mode}
              searchQuery={np.searchQuery}
              onSearchQueryChange={np.setSearchQuery}
              directionFilter={np.directionFilter}
              onDirectionFilterChange={np.setDirectionFilter}
              manageRightFilter={np.manageRightFilter}
              onToggleRightFilter={np.toggleManageRightFilter}
              incomingRequests={np.filteredIncoming}
              outgoingRequests={np.filteredOutgoing}
              filteredRelationships={np.filteredRelationships}
              allRelationships={np.allRelationships}
              onAcceptRequest={np.handleAcceptRequest}
              onRejectRequest={np.handleRejectRequest}
              onDeleteRelationship={np.handleDeleteRelationship}
            />
          ) : null
        }
        manageWorkflowsContent={
          canAccessManageNetwork ? (
            <>
              {hasTargetWorkflow && (
                <Link
                  to="/group/$id/network"
                  params={{ id: groupId }}
                  search={{ tab: 'manage-workflows' }}
                  data-action-id="groups.network.workflows.show-all"
                  className="mb-3 inline-block text-sm underline"
                >
                  {t('features.network.workflows.showAllWorkflows')}
                </Link>
              )}
              <ManageWorkflowsTab
                canManageWorkflows={canManageNetwork}
                groupId={groupId}
                groupName={np.groupName}
                allRelationships={np.allRelationships}
                incomingRequests={focusWorkflow(np.workflowIncomingRequests)}
                acceptedPendingRequests={focusWorkflow(np.workflowAcceptedPendingRequests)}
                outgoingRequests={focusWorkflow(np.workflowOutgoingRequests)}
                activeRelevantWorkflows={focusWorkflow(np.workflowActiveRelevant)}
                isWorkflowEditorOpen={np.isWorkflowEditorOpen}
                editingWorkflow={np.editingWorkflow}
                workflowDraftStartGroupId={np.workflowDraftStartGroupId}
                onWorkflowDraftStartGroupIdChange={np.setWorkflowDraftStartGroupId}
                workflowDraftName={np.workflowDraftName}
                onWorkflowDraftNameChange={np.setWorkflowDraftName}
                workflowDraftDescription={np.workflowDraftDescription}
                onWorkflowDraftDescriptionChange={np.setWorkflowDraftDescription}
                workflowDraftIsDefaultEntry={np.workflowDraftIsDefaultEntry}
                onWorkflowDraftIsDefaultEntryChange={np.setWorkflowDraftIsDefaultEntry}
                workflowDraftSteps={np.workflowDraftSteps}
                availableGroups={np.availableGroups}
                availableWorkflows={np.availableWorkflows}
                onOpenNewWorkflow={np.openNewWorkflow}
                onOpenEditWorkflow={np.openEditWorkflow}
                onCloseWorkflowEditor={np.closeWorkflowEditor}
                onAddWorkflowStep={np.addWorkflowStep}
                onUpdateWorkflowStep={np.updateWorkflowStepDraft}
                onRemoveWorkflowStep={np.removeWorkflowStep}
                onMoveWorkflowStep={np.moveWorkflowStep}
                onSaveWorkflow={np.handleSaveWorkflow}
                onDeleteWorkflow={np.handleDeleteWorkflow}
                onApproveWorkflowApproval={np.handleApproveWorkflowApproval}
                onRejectWorkflowApproval={np.handleRejectWorkflowApproval}
              />
            </>
          ) : null
        }
      />
    </div>
  );
}
