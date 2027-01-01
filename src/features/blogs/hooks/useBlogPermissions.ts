import { usePermissions } from '@/zero/rbac/usePermissions';

export function useBlogPermissions(blogId: string, groupId?: string | null) {
  const { can, isABlogger, isLoading } = usePermissions({ blogId });
  const groupPermissions = usePermissions({ groupId: groupId ?? undefined });

  return {
    canEdit: can('update', 'blogs') || Boolean(groupId && groupPermissions.can('update', 'blogs')),
    canDelete:
      can('delete', 'blogs') || Boolean(groupId && groupPermissions.can('delete', 'blogs')),
    canManageMembers: can('manage', 'blogBloggers'),
    isBlogger: isABlogger(),
    isLoading,
  };
}
