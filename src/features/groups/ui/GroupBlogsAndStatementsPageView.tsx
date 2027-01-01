import { BlogsAndStatementsView } from '@/features/content/ui/BlogsAndStatementsView';
export interface GroupBlogsAndStatementsPageViewProps {
  groupId: any;
  t: any;
  blogs: any[];
  statements: any;
  isLoading?: boolean;
  filter: any;
  setFilter: any;
  searchQuery: any;
  setSearchQuery: any;
  canCreate: any;
  canManage: any;
  canEditBlog: (blogId: string) => boolean;
  canDeleteBlog: (blogId: string) => boolean;
  canCreateBlogs: boolean;
  canCreateStatements: any;
  deleteBlog: any;
  handleDeleteBlog: any;
  getEditorUrl: any;
}

export function GroupBlogsAndStatementsPageView({
  groupId,
  blogs,
  statements,
  isLoading,
  filter,
  setFilter,
  searchQuery,
  setSearchQuery,
  canEditBlog,
  canDeleteBlog,
  canCreateBlogs,
  canCreateStatements,
  handleDeleteBlog,
  getEditorUrl,
}: GroupBlogsAndStatementsPageViewProps) {
  return (
    <BlogsAndStatementsView
      groupId={groupId}
      blogs={blogs as Parameters<typeof BlogsAndStatementsView>[0]['blogs']}
      statements={statements as Parameters<typeof BlogsAndStatementsView>[0]['statements']}
      isLoading={isLoading}
      filter={filter}
      setFilter={setFilter}
      searchQuery={searchQuery}
      setSearchQuery={setSearchQuery}
      canEditBlog={canEditBlog}
      canDeleteBlog={canDeleteBlog}
      canCreateBlog={canCreateBlogs}
      canCreateStatement={canCreateStatements}
      getEditorUrl={getEditorUrl}
      onDeleteBlog={handleDeleteBlog}
    />
  );
}
