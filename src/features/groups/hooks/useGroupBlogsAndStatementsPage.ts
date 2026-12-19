import { useState, useMemo } from 'react';
import { useBlogState } from '@/zero/blogs/useBlogState';
import { useStatementState } from '@/zero/statements/useStatementState';

type ContentFilter = 'all' | 'blogs' | 'statements';

interface UseGroupBlogsAndStatementsPageOptions {
  groupId: string;
}

export function useGroupBlogsAndStatementsPage({ groupId }: UseGroupBlogsAndStatementsPageOptions) {
  const { blogsByGroup, isLoading: isLoadingBlogs } = useBlogState({ groupId });
  const { statementsByGroup, isLoading: isLoadingStatements } = useStatementState({ groupId });

  const [filter, setFilter] = useState<ContentFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const searchTerm = searchQuery.trim().toLowerCase();

  const blogs = useMemo(() => {
    const items = blogsByGroup ?? [];
    if (!searchTerm) return items;
    return items.filter(
      b =>
        (b.title ?? '').toLowerCase().includes(searchTerm) ||
        (b.description ?? '').toLowerCase().includes(searchTerm)
    );
  }, [blogsByGroup, searchTerm]);

  const statements = useMemo(() => {
    const items = statementsByGroup ?? [];
    if (!searchTerm) return items;
    return items.filter(
      s =>
        (s.title ?? '').toLowerCase().includes(searchTerm) ||
        (s.text ?? '').toLowerCase().includes(searchTerm)
    );
  }, [statementsByGroup, searchTerm]);

  return {
    blogs,
    statements,
    isLoading: isLoadingBlogs || isLoadingStatements,
    filter,
    setFilter,
    searchQuery,
    setSearchQuery,
  };
}
