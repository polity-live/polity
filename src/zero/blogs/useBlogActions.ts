import { useCallback } from 'react';
import { useZero } from '@rocicorp/zero/react';
import { gatedToast as toast } from '@/features/notifications/utils/gated-toast';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { mutators } from '../mutators';
import { onServerError, trackServerFinalization } from '../mutate-with-server-check';
import {
  trackCreationUnlessSilent,
  type CreationMutationOptions,
} from '@/features/notifications/utils/mutation-finalization';

type ZeroMutationResult = ReturnType<ReturnType<typeof useZero>['mutate']>;

type BlogFullMutationArgs = Parameters<typeof mutators.blogs.createFull>[0];

interface BlogFullMutationResult {
  blogResult: ZeroMutationResult;
}

/**
 * Action hook for blog mutations.
 * Mutations update the client optimistically. Blog deletion callers handle
 * feedback when the server confirms the operation.
 */
export function useBlogActions() {
  const zero = useZero();
  const { t } = useTranslation();

  // ── CRUD ───────────────────────────────────────────────────────────
  const createBlog = useCallback(
    (args: Parameters<typeof mutators.blogs.create>[0], options?: CreationMutationOptions) => {
      const result = zero.mutate(mutators.blogs.create(args));
      trackCreationUnlessSilent(result, 'blog', options, args.id);
      return result;
    },
    [zero, t]
  );

  const updateBlog = useCallback(
    (args: Parameters<typeof mutators.blogs.update>[0]) => {
      const result = zero.mutate(mutators.blogs.update(args));
      onServerError(result, () => toast.error(t('features.blogs.toasts.updateFailed')));
      return result;
    },
    [zero, t]
  );

  const deleteBlog = useCallback(
    (id: string) => zero.mutate(mutators.blogs.delete({ id })),
    [zero]
  );

  // ── Entries ────────────────────────────────────────────────────────
  const createEntry = useCallback(
    (args: Parameters<typeof mutators.blogs.createEntry>[0], options?: CreationMutationOptions) => {
      const result = zero.mutate(mutators.blogs.createEntry(args));
      trackCreationUnlessSilent(result, 'blogEntry', options, args.id);
      return result;
    },
    [zero, t]
  );

  const updateEntry = useCallback(
    (args: Parameters<typeof mutators.blogs.updateEntry>[0]) => {
      const result = zero.mutate(mutators.blogs.updateEntry(args));
      onServerError(result, () => toast.error(t('features.blogs.toasts.entryUpdateFailed')));
      return result;
    },
    [zero, t]
  );

  const deleteEntry = useCallback(
    (id: string) => {
      const result = zero.mutate(mutators.blogs.deleteEntry({ id }));
      trackServerFinalization(result, {
        onSuccess: () => toast.success(t('features.blogs.toasts.entryDeleted')),
        onError: () => toast.error(t('features.blogs.toasts.entryDeleteFailed')),
      });
      return result;
    },
    [zero, t]
  );

  // ── Support Votes ──────────────────────────────────────────────────
  const setSupportVote = useCallback(
    (args: Parameters<typeof mutators.blogs.setSupportVote>[0]) =>
      zero.mutate(mutators.blogs.setSupportVote(args)),
    [zero]
  );

  const createSupportVote = useCallback(
    (args: Parameters<typeof mutators.blogs.createSupportVote>[0]) => {
      const result = zero.mutate(mutators.blogs.createSupportVote(args));
      toast.success(t('features.blogs.toasts.supportVoteAdded'));
      onServerError(result, () => toast.error(t('features.blogs.toasts.supportVoteAddFailed')));
      return result;
    },
    [zero, t]
  );

  const updateSupportVote = useCallback(
    (args: Parameters<typeof mutators.blogs.updateSupportVote>[0]) => {
      const result = zero.mutate(mutators.blogs.updateSupportVote(args));
      onServerError(result, () => toast.error(t('features.blogs.toasts.supportVoteUpdateFailed')));
      return result;
    },
    [zero, t]
  );

  const deleteSupportVote = useCallback(
    (id: string) => {
      const result = zero.mutate(mutators.blogs.deleteSupportVote({ id }));
      toast.success(t('features.blogs.toasts.supportVoteRemoved'));
      onServerError(result, () => toast.error(t('features.blogs.toasts.supportVoteRemoveFailed')));
      return result;
    },
    [zero, t]
  );

  // ── Silent Operations (no toasts) ─────────────────────────────────

  /** Update blog without toast — for auto-save scenarios */
  const updateBlogSilent = useCallback(
    (args: Parameters<typeof mutators.blogs.update>[0]) => {
      const result = zero.mutate(mutators.blogs.update(args));
      onServerError(result, msg => console.error('Silent blog update failed:', msg));
      return result;
    },
    [zero]
  );

  /** Full blog creation. The server-side create mutator bootstraps roles, rights, and owner entry. */
  const createBlogFull = useCallback(
    (args: BlogFullMutationArgs, options?: CreationMutationOptions) => {
      const blogResult = zero.mutate(mutators.blogs.createFull(args));
      trackCreationUnlessSilent(blogResult, 'blog', options, args.blog.id);

      return {
        blogResult,
      } satisfies BlogFullMutationResult;
    },
    [zero]
  );

  /** Subscribe to a blog without toast (caller manages UX) */
  const subscribeToBlog = useCallback(
    (args: Parameters<typeof mutators.common.subscribe>[0]) => {
      const result = zero.mutate(mutators.common.subscribe(args));
      onServerError(result, msg => console.error('Failed to subscribe to blog:', msg));
      return result;
    },
    [zero]
  );

  /** Unsubscribe from a blog without toast (caller manages UX) */
  const unsubscribeFromBlog = useCallback(
    (id: string) => {
      const result = zero.mutate(mutators.common.unsubscribe({ id }));
      onServerError(result, msg => console.error('Failed to unsubscribe from blog:', msg));
      return result;
    },
    [zero]
  );

  return {
    // CRUD
    createBlog,
    updateBlog,
    deleteBlog,

    // Entries
    createEntry,
    updateEntry,
    deleteEntry,

    // Support Votes
    setSupportVote,
    createSupportVote,
    updateSupportVote,
    deleteSupportVote,

    // Silent Operations
    updateBlogSilent,
    createBlogFull,
    subscribeToBlog,
    unsubscribeFromBlog,
  };
}
