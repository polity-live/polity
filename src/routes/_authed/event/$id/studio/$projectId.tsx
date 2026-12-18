import { createFileRoute } from '@tanstack/react-router';
import { studioProjectSearchSchema } from '@/features/communication-studio/logic/project-routes';
import { StudioProjectAccess } from '@/features/communication-studio/ui/StudioProjectAccess';

export const Route = createFileRoute('/_authed/event/$id/studio/$projectId')({
  validateSearch: studioProjectSearchSchema,
  component: EventStudioProject,
});

function EventStudioProject() {
  const { id, projectId } = Route.useParams();
  const { conversationId, workspaceId, focusNodeId } = Route.useSearch();
  const navigate = Route.useNavigate();

  return (
    <StudioProjectAccess
      eventId={id}
      projectId={projectId}
      conversationId={conversationId}
      workspaceId={workspaceId}
      focusNodeId={focusNodeId}
      onFocusHandled={nextWorkspaceId =>
        void navigate({ search: { conversationId, workspaceId: nextWorkspaceId }, replace: true })
      }
      open={next =>
        void navigate({ to: '/event/$id/studio/$projectId', params: { id, projectId: next } })
      }
    />
  );
}
