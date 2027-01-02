import { createFileRoute, notFound } from '@tanstack/react-router';
import { GroupOperationPageContainer } from '@/features/groups/ui/GroupOperationPageContainer';
import { operationSections } from '@/features/groups/logic/operationSections';

export const Route = createFileRoute('/_authed/group/$id/operation_/$section')({
  beforeLoad: ({ params }) => {
    if (!operationSections.some(section => section === params.section)) throw notFound();
  },
  component: GroupOperationSection,
});

function GroupOperationSection() {
  const { id, section } = Route.useParams();
  return <GroupOperationPageContainer groupId={id} hash="" section={section} />;
}
