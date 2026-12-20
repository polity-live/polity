import { useGroupBlogsAndStatementsPage } from '@/features/groups/hooks/useGroupBlogsAndStatementsPage';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { usePermissionEvaluator, usePermissions } from '@/zero/rbac';
import { useBlogActions } from '@/zero/blogs/useBlogActions';
import { toast } from '@/features/shared/ui/ui/sonner';
import { serverConfirmed } from '@/zero/mutate-with-server-check';

interface GroupBlogsAndStatementsPageProps {
  groupId: string;
}
export function useGroupBlogsAndStatementsPageController({
  groupId,
}: GroupBlogsAndStatementsPageProps) {
  const { t } = useTranslation();
  const { blogs, statements, isLoading, filter, setFilter, searchQuery, setSearchQuery } =
    useGroupBlogsAndStatementsPage({ groupId });

  const { canCreate, canManage } = usePermissions({ groupId });
  const { can } = usePermissionEvaluator();
  const canEditBlog = (blogId: string) => can({ groupId, blogId }, 'update', 'blogs');
  const canDeleteBlog = (blogId: string) => can({ groupId, blogId }, 'delete', 'blogs');
  const canCreateBlogs = canCreate('blogs');
  // Statements do not have a separate group-scoped RBAC resource yet, so they
  // currently follow the same group content permission as blogs.
  const canCreateStatements = canCreateBlogs;
  const { deleteBlog } = useBlogActions();

  const handleDeleteBlog = async (blogId: string) => {
    if (!confirm(t('features.blogs.detail.confirmDelete'))) return;
    try {
      await serverConfirmed(deleteBlog(blogId));
      toast.success(t('features.blogs.detail.blogDeleted'));
    } catch {
      toast.error(t('features.blogs.detail.blogDeleteFailed'));
    }
  };

  const getEditorUrl = (blogId: string) => `/group/${groupId}/blog/${blogId}/editor`;
  return {
    groupId,
    t,
    blogs,
    statements,
    isLoading,
    filter,
    setFilter,
    searchQuery,
    setSearchQuery,
    canCreate,
    canManage,
    canEditBlog,
    canDeleteBlog,
    canCreateBlogs,
    canCreateStatements,
    deleteBlog,
    handleDeleteBlog,
    getEditorUrl,
  };
}
