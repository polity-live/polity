import { Link } from '@tanstack/react-router';
import { tabListClassName, tabTriggerClassName } from '@/features/shared/ui/ui/tabs';
import { revealSelectedItem } from '@/features/shared/ui/navigation/revealSelectedItem';
import { cn } from '@/features/shared/utils/utils';
import { operationSections, type OperationSection } from '../logic/operationSections';
import { AccessDenied } from '@/features/auth/ui/AccessDenied';
import { GroupDocumentsList } from '@/features/documents/ui/GroupDocumentsList';
import { GroupDatasetsSection } from '@/features/groups/ui/GroupDatasetsSection';
import { PaymentsSection } from '@/features/groups/ui/PaymentsSection';
import { TodosSection } from '@/features/groups/ui/TodosSection';
import { AddLinkDialog } from '@/features/network/ui/AddLinkDialog';
import { LinksSection } from '@/features/network/ui/LinksSection';
import { translate as translateText } from '@/features/shared/hooks/use-translation';
import { Panel, PanelContent, PanelHeader, PanelTitle } from '@/features/shared/ui/layout';
import { PageSkeleton } from '@/features/shared/ui/feedback';
import { AuthorizedGroupOperationPage } from './AuthorizedGroupOperationPage';
export interface GroupOperationPageContainerViewProps {
  groupId: any;
  hash: string;
  section?: string;
  canManage: any;
  canView: any;
  isLoading: any;
  isMember: any;
  canViewDatasets: any;
  canViewDocuments: any;
  canViewLinks: any;
  canViewPayments: any;
  canViewTodos: any;
  canAccessOperation: any;
}

export function GroupOperationPageContainerView({
  groupId,
  hash,
  section,
  canManage,
  isLoading,
  isMember,
  canViewDatasets,
  canViewDocuments,
  canViewLinks,
  canViewPayments,
  canViewTodos,
  canAccessOperation,
}: GroupOperationPageContainerViewProps) {
  if (isLoading) {
    return <PageSkeleton variant="settings" />;
  }

  if (!isMember() || !canAccessOperation) {
    return <AccessDenied />;
  }

  return (
    <AuthorizedGroupOperationPage
      canManageDocuments={canManage('groupDocuments')}
      canManageDatasets={canManage('groupDatasets')}
      canManageLinks={canManage('groupLinks')}
      canManagePayments={canManage('groupPayments')}
      canManageTodos={canManage('groupTodos')}
      canViewDatasets={canViewDatasets}
      canViewDocuments={canViewDocuments}
      canViewLinks={canViewLinks}
      canViewPayments={canViewPayments}
      canViewTodos={canViewTodos}
      groupId={groupId}
      hash={hash}
      section={section}
    />
  );
}

export interface GroupOperationPageViewProps {
  section?: string;
  canManageDatasets: boolean;
  canManageDocuments: boolean;
  canManageLinks: boolean;
  canManagePayments: boolean;
  canManageTodos: boolean;
  canViewDatasets: boolean;
  canViewDocuments: boolean;
  canViewLinks: boolean;
  canViewPayments: boolean;
  canViewTodos: boolean;
  groupId: string;
  userId: any;
  groupName: any;
  links: any;
  linkDialogOpen: boolean;
  onLinkDialogOpenChange: (open: boolean) => void;
  handleAddLink: any;
  payments: any;
  summary: any;
  incomeData: any;
  expenditureData: any;
  todos: any[];
  todoViewMode: any;
  onTodoViewModeChange: any;
  onToggleTodoComplete: any;
}

export function GroupOperationPageView({
  section,
  canManageDatasets,
  canManageDocuments,
  canManageLinks,
  canManagePayments,
  canManageTodos,
  canViewDatasets,
  canViewDocuments,
  canViewLinks,
  canViewPayments,
  canViewTodos,
  groupId,
  userId,
  groupName,
  links,
  linkDialogOpen,
  onLinkDialogOpenChange,
  handleAddLink,
  payments,
  summary,
  incomeData,
  expenditureData,
  todos,
  todoViewMode,
  onTodoViewModeChange,
  onToggleTodoComplete,
}: GroupOperationPageViewProps) {
  const visible: Record<OperationSection, boolean> = {
    todo: canViewTodos,
    links: canViewLinks,
    payments: canViewPayments,
    documents: canViewDocuments,
    datasets: canViewDatasets,
  };
  const labels = {
    todo: translateText('navigation.primary.todos'),
    links: translateText('generated.inline.0799_links_014bcd65'),
    payments: translateText('generated.inline.0696_payments_44357ae5'),
    documents: translateText('generated.inline.1268_documents_687c8286'),
    datasets: translateText('features.groups.datasets.title', 'Datasets'),
  };
  const tabs = operationSections.filter(tab => visible[tab]);
  const active = section ?? tabs[0];
  if (!tabs.some(tab => tab === active)) return <AccessDenied />;

  return (
    <div data-ui-operations className="min-w-0 space-y-5">
      <nav
        aria-label={translateText('navigation.secondary.group.operation')}
        data-slot="tabs-list"
        data-horizontal-rail=""
        className={cn(
          tabListClassName,
          'border-border/60 bg-muted/35 w-full gap-1 rounded-lg shadow-none'
        )}
      >
        {tabs.map(tab => (
          <Link
            key={tab}
            to="/group/$id/operation/$section"
            params={{ id: groupId, section: tab }}
            ref={active === tab ? revealSelectedItem : undefined}
            data-action-id="groups.operation.section.select"
            data-slot="tabs-trigger"
            data-state={active === tab ? 'active' : 'inactive'}
            aria-current={active === tab ? 'page' : undefined}
            className={cn(
              tabTriggerClassName,
              'min-h-9 shrink-0 rounded-md data-[state=active]:shadow-none'
            )}
          >
            {labels[tab]}
          </Link>
        ))}
      </nav>
      {active === 'datasets' ? (
        <Panel surface="canvas" className="space-y-4">
          <PanelHeader className="p-0 sm:p-0">
            <PanelTitle>{translateText('features.groups.datasets.title', 'Datasets')}</PanelTitle>
          </PanelHeader>
          <PanelContent className="p-0 sm:p-0">
            <GroupDatasetsSection groupId={groupId} canManageDatasets={canManageDatasets} />
          </PanelContent>
        </Panel>
      ) : null}

      {active === 'links' ? (
        <LinksSection
          links={links}
          addLinkButton={
            canManageLinks ? (
              <AddLinkDialog
                data-action-scope="presentation"
                isOpen={linkDialogOpen}
                onOpenChange={onLinkDialogOpenChange}
                onSubmit={handleAddLink}
              />
            ) : null
          }
        />
      ) : null}

      {active === 'payments' ? (
        <section id="payments">
          <PaymentsSection
            canManagePayments={canManagePayments}
            groupId={groupId}
            storageKey={`group-${groupId}-payments`}
            payments={payments}
            summary={summary}
            incomeData={incomeData}
            expenditureData={expenditureData}
          />
        </section>
      ) : null}

      {active === 'todo' ? (
        <section id="todos">
          <TodosSection
            canManageTodos={canManageTodos}
            groupId={groupId}
            storageKey={`group-${groupId}-todos`}
            todos={todos}
            viewMode={todoViewMode}
            onViewModeChange={onTodoViewModeChange}
            onToggleComplete={onToggleTodoComplete}
          />
        </section>
      ) : null}

      {active === 'documents' ? (
        <Panel surface="canvas" className="space-y-4">
          <PanelHeader className="p-0 sm:p-0">
            <PanelTitle>{translateText('generated.inline.1268_documents_687c8286')}</PanelTitle>
          </PanelHeader>
          <PanelContent className="p-0 sm:p-0">
            <GroupDocumentsList
              groupId={groupId}
              groupName={groupName}
              userId={userId}
              storageKey={`group-${groupId}-documents`}
              canManageDocuments={canManageDocuments}
            />
          </PanelContent>
        </Panel>
      ) : null}
    </div>
  );
}
