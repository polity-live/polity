import { createFileRoute } from '@tanstack/react-router';
import { AccessDenied } from '@/features/auth/ui/AccessDenied';
import { useBlogPermissions } from '@/features/blogs/hooks/useBlogPermissions';
import { EditorView } from '@/features/editor/ui/EditorView';
import { PageSkeleton } from '@/features/shared/ui/feedback';
import { useAuth } from '@/providers/auth-provider';
import { useUserState } from '@/zero/users/useUserState';
import { mapEditorUserRecord } from '@/routes/_authed';

export const Route = createFileRoute('/_authed/group/$id/blog/$entryId/editor')({
  component: GroupBlogEditorPage,
});

function GroupBlogEditorPage() {
  const { id, entryId } = Route.useParams();
  const { user } = useAuth();
  const { currentUser } = useUserState();
  const { canEdit, canManageMembers, isLoading } = useBlogPermissions(entryId, id);

  if (isLoading) {
    return <PageSkeleton />;
  }

  if (!user || !canEdit) {
    return <AccessDenied />;
  }

  const userRecord = mapEditorUserRecord(currentUser, user?.email);

  return (
    <EditorView
      entityType="blog"
      entityId={entryId}
      userId={user.id}
      userRecord={userRecord}
      capabilities={{ invites: canManageMembers }}
    />
  );
}
