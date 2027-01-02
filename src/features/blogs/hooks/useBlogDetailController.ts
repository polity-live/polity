import { useMemo, useRef, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useZero } from '@rocicorp/zero/react';
import type { Value } from 'platejs';

import {
  useTranslation,
  translate as translateText,
} from '@/features/shared/hooks/use-translation';
import { useCreateRecoveryDraft } from '@/features/create/logic/createFinalization';
import type { CommentData } from '@/features/shared/ui/comments';
import { toast } from '@/features/shared/ui/ui/sonner';
import type { VoteValue } from '@/features/shared/ui/voting';
import { useAuth } from '@/providers/auth-provider';
import { extractHashtags } from '@/zero/common/hashtagHelpers';
import { useDocumentActions } from '@/zero/documents/useDocumentActions';
import { mutators } from '@/zero/mutators';
import { useBlogActions } from '@/zero/blogs/useBlogActions';
import { blogSupportChoice } from '@/zero/blogs/support-votes';
import { latestSupportVotesByUser } from '@/zero/votes/support-votes';
import { useBlogState } from '@/zero/blogs/useBlogState';
import { serverConfirmed, waitForClientApply } from '@/zero/mutate-with-server-check';
import { useSubscribeBlog } from './useSubscribeBlog';
import { useBlogPermissions } from './useBlogPermissions';

interface UseBlogDetailControllerOptions {
  blogId: string;
}

function mapBlogComments(commentsRows: NonNullable<ReturnType<typeof useBlogState>['comments']>) {
  // Zero returns all comments as flat rows and repeats each direct reply
  // under its parent. Reuse the same object at every depth so the shared
  // renderer can count all rows while only rendering roots at the top.
  type Row = (typeof commentsRows)[number];
  function toComment(comment: Row | NonNullable<Row['replies']>[number]): CommentData {
    return {
      id: comment.id,
      text: comment.content ?? '',
      createdAt: comment.created_at ?? 0,
      upvotes: comment.upvotes ?? 0,
      downvotes: comment.downvotes ?? 0,
      creator: comment.user
        ? {
            id: comment.user.id,
            name:
              [comment.user.first_name, comment.user.last_name].filter(Boolean).join(' ') ||
              undefined,
            handle: comment.user.handle ?? undefined,
            avatar: comment.user.avatar ?? undefined,
          }
        : undefined,
      votes: (comment.votes ?? []).map(vote => ({
        id: vote.id,
        vote: vote.vote ?? 0,
        user: vote.user ? { id: vote.user.id } : undefined,
      })),
      replies: [],
    };
  }
  const byId = new Map(commentsRows.map(row => [row.id, toComment(row)]));
  for (const row of commentsRows) {
    const parent = byId.get(row.id);
    if (!parent?.replies) continue;
    for (const reply of row.replies ?? []) {
      const child = byId.get(reply.id) ?? toComment(reply);
      child.parent_id = parent.id;
      parent.replies.push(child);
    }
  }
  return [...byId.values()];
}

export function useBlogDetailController({ blogId }: UseBlogDetailControllerOptions) {
  const navigate = useNavigate();
  const zero = useZero();
  const { user } = useAuth();
  const { t } = useTranslation();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [isVoting, setIsVoting] = useState(false);
  const votePending = useRef(false);
  const recoveryDraft = useCreateRecoveryDraft('blog', blogId);

  const blogActions = useBlogActions();
  const { addComment: addCommentAction, voteComment } = useDocumentActions();
  const {
    isSubscribed,
    subscriberCount,
    toggleSubscribe,
    isLoading: subscribeLoading,
  } = useSubscribeBlog(blogId);

  const {
    blogWithDetails,
    comments: commentsRows,
    blogThread,
  } = useBlogState({
    blogId,
    includeDetails: true,
    includeComments: true,
  });

  const blog = blogWithDetails;
  const comments = useMemo(() => mapBlogComments(commentsRows || []), [commentsRows]);

  const { canEdit, canDelete } = useBlogPermissions(blogId, blog?.group_id);

  const userVote = user?.id
    ? latestSupportVotesByUser(blog?.support_votes ?? []).get(user.id)
    : undefined;
  const currentVoteValue = blogSupportChoice(userVote?.vote);

  const handleVote = async (voteValue: VoteValue) => {
    if (!user?.id) {
      toast.error(translateText('generated.inline.0138_please_log_in_to_vote_59574e84'));
      return;
    }
    if (!blog || votePending.current || currentVoteValue === voteValue) return;

    votePending.current = true;
    setIsVoting(true);
    try {
      await serverConfirmed(
        blogActions.setSupportVote({ id: crypto.randomUUID(), blog_id: blogId, vote: voteValue })
      );
      if (voteValue === 0) toast.success(t('features.blogs.toasts.supportVoteRemoved'));
      else if (currentVoteValue === 0) toast.success(t('features.blogs.toasts.supportVoteAdded'));
    } catch (error) {
      console.error('Error voting:', error);
      toast.error(translateText('generated.inline.0140_failed_to_vote_68d9f4e2'));
    } finally {
      votePending.current = false;
      setIsVoting(false);
    }
  };

  const handleAddComment = async (text: string, parentId?: string) => {
    if (!text.trim() || !user?.id) return;
    try {
      if (!blogThread) {
        await waitForClientApply(
          zero.mutate(
            mutators.documents.createThread({
              id: blogId,
              document_id: null,
              amendment_id: null,
              statement_id: null,
              blog_id: blogId,
              todo_id: null,
              content: null,
              status: 'open',
              resolved_at: null,
              position: null,
              user_id: user.id,
              upvotes: 0,
              downvotes: 0,
            })
          )
        );
      }

      await waitForClientApply(
        addCommentAction({
          id: crypto.randomUUID(),
          thread_id: blogId,
          parent_id: parentId || null,
          content: text,
          upvotes: 0,
          downvotes: 0,
          user_id: user.id,
        })
      );
      toast.success(translateText('generated.inline.0263_comment_posted_successfully_eb634c77'));
    } catch (error) {
      console.error('Error posting comment:', error);
      toast.error(translateText('generated.inline.0264_failed_to_post_comment_9008b631'));
    }
  };

  const handleCommentVote = async (commentId: string, voteValue: number) => {
    if (!user?.id) return;
    try {
      await waitForClientApply(
        voteComment({
          id: crypto.randomUUID(),
          comment_id: commentId,
          user_id: user.id,
          vote: voteValue,
        })
      );
    } catch (error) {
      console.error('Error voting on comment:', error);
    }
  };

  const handleDeleteBlog = async () => {
    try {
      await serverConfirmed(blogActions.deleteBlog(blogId));
      toast.success(t('features.blogs.detail.blogDeleted'));
      const groupId = blog?.group_id;
      if (groupId) {
        navigate({ to: '/group/$id/blogs-and-statements', params: { id: groupId } });
      } else {
        navigate({ to: '/' });
      }
    } catch (error) {
      console.error('Error deleting blog:', error);
      toast.error(t('features.blogs.detail.blogDeleteFailed'));
    }
  };

  const author =
    blog?.bloggers?.find(blogger => blogger.status === 'owner')?.user || blog?.bloggers?.[0]?.user;
  const authorName =
    [author?.first_name, author?.last_name].filter(Boolean).join(' ') ||
    translateText('generated.inline.0031_unknown_bc7819b3');
  const editorUrl = blog?.group_id
    ? `/group/${blog.group_id}/blog/${blogId}/editor`
    : `/user/${author?.id || user?.id}/blog/${blogId}/editor`;
  const blogViewUrl = blog?.group_id
    ? `/group/${blog.group_id}/blog/${blogId}`
    : `/user/${author?.id || user?.id}/blog/${blogId}`;
  const commentCount = blog?.comment_count ?? comments.length;

  return {
    author: author
      ? {
          id: author.id,
          avatar: author.avatar,
          firstName: author.first_name,
          handle: author.handle,
          name: authorName,
        }
      : undefined,
    blogId,
    recoveryDraft: blog ? null : recoveryDraft,
    bloggers: blog?.bloggers ?? [],
    canDelete,
    canEdit,
    commentCount,
    comments,
    content: blog?.content as Value | null | undefined,
    currentUserId: user?.id,
    currentVoteValue,
    date: blog?.date,
    deleteOpen,
    downvotes: blog?.downvotes ?? 0,
    editorUrl,
    hashtags: blog?.blog_hashtags ? extractHashtags([...blog.blog_hashtags]) : [],
    imageUrl: blog?.image_url,
    isLoaded: Boolean(blogWithDetails),
    isSubscribed,
    onAddComment: handleAddComment,
    onCommentVote: handleCommentVote,
    onConfirmDelete: handleDeleteBlog,
    onDeleteOpenChange: setDeleteOpen,
    onSubscribeToggle: toggleSubscribe,
    onVote: handleVote,
    shareContextItem: {
      id: blogId,
      type: 'blog' as const,
      title: blog?.title ?? '',
      createdAt: new Date(),
      authorId: author?.id,
      authorName,
      authorAvatar: author?.avatar ?? undefined,
      groupId: blog?.group_id ?? undefined,
      commentCount,
    },
    subscriberCount,
    subscribeLoading,
    isVoting,
    supporterCount: blog?.supporter_count ?? blog?.upvotes ?? 0,
    title: blog?.title,
    visibility: blog?.visibility,
    upvotes: blog?.upvotes ?? 0,
    videoUrl: blog?.video_url,
    viewUrl: blogViewUrl,
  };
}
