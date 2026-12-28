import { useCallback, useMemo, useRef, useState } from 'react';
import { useStatementState } from '@/zero/statements/useStatementState';
import {
  useStatementMutations,
  type StatementUpdateOptions,
} from '@/features/statements/hooks/useStatementMutations';
import { useDocumentActions } from '@/zero/documents/useDocumentActions';
import { useAuth } from '@/providers/auth-provider';
import type { VoteValue } from '@/features/shared/ui/voting/VoteButtons';
import type { CommentData } from '@/features/shared/ui/comments/CommentItem';
import { checkEntityAccess } from '@/features/auth/logic/checkEntityAccess';
import { canViewExpiredStatement } from '@/zero/statements/content';
import { serverConfirmed, waitForClientApply } from '@/zero/mutate-with-server-check';
import { latestSupportVotesByUser } from '@/zero/votes/support-votes';
import { gatedToast as toast } from '@/features/notifications/utils/gated-toast';
import { translate as translateText } from '@/features/shared/hooks/use-translation';

interface UseStatementDetailOptions {
  id: string;
}

export function useStatementDetail({ id }: UseStatementDetailOptions) {
  const { user } = useAuth();
  const userId = user?.id;

  const { statementWithDetails: statement, isLoading } = useStatementState({
    id,
    includeDetails: true,
  });

  const {
    deleteStatement,
    updateStatement,
    setSupportVote,
    createSurveyVote,
    deleteSurveyVote,
    isLoading: isSavingEdit,
  } = useStatementMutations();

  const { createThread, addComment, voteComment, updateCommentVote, deleteCommentVote } =
    useDocumentActions();

  // ── Edit state ─────────────────────────────────────────────────
  const [isEditOpen, setIsEditOpen] = useState(false);

  const handleEditOpen = useCallback(() => setIsEditOpen(true), []);
  const handleEditClose = useCallback(() => setIsEditOpen(false), []);

  const handleUpdate = useCallback(
    async (text: string | null, options?: StatementUpdateOptions) => {
      const result = await updateStatement(id, text, options);
      if (result.success) setIsEditOpen(false);
    },
    [id, updateStatement]
  );

  // ── Vote handling ──────────────────────────────────────────────
  const computedUpvotes = statement?.upvotes ?? 0;
  const computedDownvotes = statement?.downvotes ?? 0;
  const currentVote = userId
    ? latestSupportVotesByUser(statement?.support_votes ?? []).get(userId)
    : undefined;
  const currentVoteValue: VoteValue =
    currentVote?.vote === 1 || currentVote?.vote === -1 ? currentVote.vote : 0;
  const votePending = useRef(false);
  const [isVotePending, setIsVotePending] = useState(false);

  const handleVote = useCallback(
    async (value: VoteValue) => {
      if (!userId || !statement || votePending.current) return;
      votePending.current = true;
      setIsVotePending(true);
      try {
        await serverConfirmed(
          setSupportVote({
            id: crypto.randomUUID(),
            statement_id: id,
            vote: value,
          })
        );
      } catch {
        toast.error(translateText('features.statements.toasts.voteFailed'));
      } finally {
        votePending.current = false;
        setIsVotePending(false);
      }
    },
    [userId, id, statement, setSupportVote]
  );

  // ── Survey handling ────────────────────────────────────────────
  const survey = useMemo(() => {
    const surveys = statement?.surveys ?? [];
    return surveys[0] ?? null;
  }, [statement]);

  const surveyVotePending = useRef(false);
  const [isSurveyVotePending, setIsSurveyVotePending] = useState(false);
  const submitSurveyVote = useCallback(
    async (mutate: () => ReturnType<typeof createSurveyVote>, showConfirmation = false) => {
      if (!userId || surveyVotePending.current) return;
      surveyVotePending.current = true;
      setIsSurveyVotePending(true);
      try {
        await serverConfirmed(mutate());
        if (showConfirmation)
          toast.success(translateText('features.statements.toasts.surveyVoteCast'));
      } catch {
        toast.error(translateText('features.statements.toasts.surveyVoteFailed'));
      } finally {
        surveyVotePending.current = false;
        setIsSurveyVotePending(false);
      }
    },
    [userId]
  );

  const handleSurveyVote = useCallback(
    (optionId: string, existingVoteId?: string) =>
      submitSurveyVote(
        () =>
          createSurveyVote({
            id: crypto.randomUUID(),
            option_id: optionId,
            ...(existingVoteId ? { replace_vote_id: existingVoteId } : {}),
          }),
        true
      ),
    [createSurveyVote, submitSurveyVote]
  );

  const handleSurveyRetract = useCallback(
    (voteId: string) => submitSurveyVote(() => deleteSurveyVote(voteId)),
    [deleteSurveyVote, submitSurveyVote]
  );

  // ── Delete ─────────────────────────────────────────────────────
  const handleDelete = useCallback(async () => {
    await deleteStatement(id);
  }, [id, deleteStatement]);

  // ── Thread / Comment handling ──────────────────────────────────
  const threads = statement?.threads ?? [];

  // Get or lazily create the single discussion thread for this statement
  const discussionThread = threads[0] ?? null;

  // Type aliases for the 3 levels of comment nesting the query returns
  type TopComment = NonNullable<typeof discussionThread>['comments'][number];
  type Level1Reply = TopComment['replies'][number];
  type Level2Reply = Level1Reply['replies'][number];
  type AnyComment = TopComment | Level1Reply | Level2Reply;

  // Count all comments (including nested replies) across all threads
  const computedCommentCount = useMemo(() => {
    let count = 0;
    for (const thread of threads) {
      for (const c of thread.comments ?? []) {
        count++;
        for (const r1 of c.replies ?? []) {
          count++;
          count += r1.replies?.length ?? 0;
        }
      }
    }
    return count;
  }, [threads]);

  // Map all comments (from all threads) into CommentData shape
  const comments: CommentData[] = useMemo(() => {
    if (!discussionThread) return [];
    const rawComments = discussionThread.comments ?? [];

    const mapComment = (c: AnyComment): CommentData => ({
      id: c.id,
      text: c.content ?? '',
      createdAt: c.created_at,
      upvotes: c.upvotes ?? 0,
      downvotes: c.downvotes ?? 0,
      creator: c.user
        ? {
            id: c.user.id,
            name:
              `${c.user.first_name ?? ''} ${c.user.last_name ?? ''}`.trim() ||
              c.user.handle ||
              'Unknown',
            handle: c.user.handle ?? undefined,
            avatar: c.user.avatar ?? undefined,
          }
        : undefined,
      votes: [...c.votes].map(v => ({
        id: v.id,
        vote: v.vote ?? 0,
        user: v.user ? { id: v.user.id } : undefined,
      })),
      replies: 'replies' in c ? [...(c.replies as readonly AnyComment[])].map(mapComment) : [],
    });

    // Top-level: comments with no parent_id
    return rawComments.filter(c => !c.parent_id).map(mapComment);
  }, [discussionThread]);

  const handleAddComment = useCallback(
    async (text: string, parentId?: string) => {
      if (!userId) return;
      let threadId = discussionThread?.id;

      // Create thread on first comment
      if (!threadId) {
        threadId = crypto.randomUUID();
        await waitForClientApply(
          createThread({
            id: threadId,
            statement_id: id,
            document_id: null,
            amendment_id: null,
            blog_id: null,
            todo_id: null,
            content: null,
            status: 'open',
            resolved_at: null,
            upvotes: 0,
            downvotes: 0,
            position: null,
            user_id: userId,
          })
        );
      }

      await waitForClientApply(
        addComment({
          id: crypto.randomUUID(),
          thread_id: threadId,
          parent_id: parentId ?? null,
          content: text,
          user_id: userId,
          upvotes: 0,
          downvotes: 0,
        })
      );
    },
    [userId, id, discussionThread, createThread, addComment]
  );

  const handleCommentVote = useCallback(
    async (commentId: string, voteValue: number, existingVote?: { id: string; vote: number }) => {
      if (!userId) return;
      if (existingVote) {
        if (existingVote.vote === voteValue) {
          await waitForClientApply(deleteCommentVote(existingVote.id));
        } else {
          await waitForClientApply(updateCommentVote({ id: existingVote.id, vote: voteValue }));
        }
      } else {
        await waitForClientApply(
          voteComment({
            id: crypto.randomUUID(),
            comment_id: commentId,
            vote: voteValue,
            user_id: userId,
          })
        );
      }
    },
    [userId, voteComment, updateCommentVote, deleteCommentVote]
  );

  const isOwner = !!userId && statement?.user_id === userId;

  // Visibility access check
  const canAccess =
    checkEntityAccess(statement?.visibility, !!userId, isOwner) &&
    canViewExpiredStatement(statement, userId);

  return {
    statement,
    isLoading,
    userId,
    isOwner,
    canAccess,
    // edit
    isEditOpen,
    isSavingEdit,
    handleEditOpen,
    handleEditClose,
    handleUpdate,
    // vote
    computedUpvotes,
    computedDownvotes,
    currentVoteValue,
    isVotePending,
    handleVote,
    // survey
    survey,
    isSurveyVotePending,
    handleSurveyVote,
    handleSurveyRetract,
    // comments
    comments,
    handleAddComment,
    handleCommentVote,
    // actions
    handleDelete,
    computedCommentCount,
  };
}
