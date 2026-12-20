import { defineMutator } from '@rocicorp/zero';
import { mutators } from '../mutators';
import { zql } from '../schema';
import { fireNotification } from '../server-notify';
import { userName, recomputeBlogCounters } from '../server-helpers';
import { syncEntityHashtagsForCreate } from '../common/server-hashtags';
import {
  createBlogSchema,
  createBlogFullMutatorSchema,
  createBlogBloggerSchema,
  updateBlogBloggerSchema,
  deleteBlogBloggerSchema,
  updateBlogSchema,
  deleteBlogSchema,
} from './schema';
import {
  createBlogSupportVoteSchema,
  updateBlogSupportVoteSchema,
  deleteBlogSupportVoteSchema,
  setBlogSupportVoteSchema,
} from '../votes/schema';
import { setBlogSupportVote } from './shared-mutators';

/** Server-only mutators — override the shared mutators with additional server-side logic (e.g. notifications). */
const APPROVED_BLOGGER_STATUSES = new Set(['member', 'writer']);

async function loadBlogNotificationContext(
  tx: Parameters<typeof mutators.blogs.update.fn>[0]['tx'],
  blogId: string
) {
  const [blogRow, ownerRelation] = await Promise.all([
    tx.run(zql.blog.where('id', blogId).one()),
    tx.run(zql.blog_blogger.where('blog_id', blogId).where('status', 'owner').one()),
  ]);

  return {
    blogTitle: blogRow?.title ?? 'Blog',
    groupId: blogRow?.group_id ?? undefined,
    ownerId: ownerRelation?.user_id ?? undefined,
  };
}

async function notifyBlogVote(
  tx: Parameters<typeof mutators.blogs.update.fn>[0]['tx'],
  userId: string,
  blogId: string,
  vote: number
) {
  const [senderName, blogContext] = await Promise.all([
    userName(tx, userId),
    loadBlogNotificationContext(tx, blogId),
  ]);

  fireNotification('notifyBlogVoted', {
    senderId: userId,
    senderName,
    recipientUserId: blogContext.ownerId,
    blogId,
    blogTitle: blogContext.blogTitle,
    voteType: vote > 0 ? 'upvote' : 'downvote',
    groupId: blogContext.groupId,
    ownerId: blogContext.ownerId,
  });
}

export const blogServerMutators = {
  create: defineMutator(createBlogSchema, async ({ tx, ctx, args }) => {
    await mutators.blogs.create.fn({ tx, ctx, args });
  }),

  createFull: defineMutator(createBlogFullMutatorSchema, async ({ tx, ctx, args }) => {
    await blogServerMutators.create.fn({ tx, ctx, args: args.blog });
    await syncEntityHashtagsForCreate(tx, ctx, 'blog', args.blog.id, args.hashtags);

    if (args.timeline_event) {
      await tx.mutate.timeline_event.insert({
        ...args.timeline_event,
        created_at: Date.now(),
      });
    }
  }),

  createEntry: defineMutator(createBlogBloggerSchema, async ({ tx, ctx, args }) => {
    await mutators.blogs.createEntry.fn({ tx, ctx, args });

    const blogContext = await loadBlogNotificationContext(tx, args.blog_id);

    if (args.status === 'invited') {
      fireNotification('notifyBloggerInvited', {
        senderId: ctx.userID,
        recipientUserId: args.user_id,
        blogId: args.blog_id,
        blogTitle: blogContext.blogTitle,
        groupId: blogContext.groupId,
        ownerId: blogContext.ownerId,
      });
      return;
    }

    if (args.status === 'requested') {
      const senderName = await userName(tx, ctx.userID);
      fireNotification('notifyBlogWriterRequest', {
        senderId: ctx.userID,
        senderName,
        blogId: args.blog_id,
        blogTitle: blogContext.blogTitle,
        groupId: blogContext.groupId,
        ownerId: blogContext.ownerId,
      });
    }
  }),

  updateEntry: defineMutator(updateBlogBloggerSchema, async ({ tx, ctx, args }) => {
    const oldEntry = await tx.run(zql.blog_blogger.where('id', args.id).one());

    await mutators.blogs.updateEntry.fn({ tx, ctx, args });

    if (!oldEntry) return;

    const bId = oldEntry.blog_id;
    const entryUserId = oldEntry.user_id;
    const oldStatus = oldEntry.status;
    const newStatus = args.status ?? oldStatus;
    const isSelf = ctx.userID === entryUserId;

    const blogContext = await loadBlogNotificationContext(tx, bId);

    if (
      newStatus !== oldStatus &&
      APPROVED_BLOGGER_STATUSES.has(newStatus ?? '') &&
      (oldStatus === 'invited' || oldStatus === 'requested')
    ) {
      if (isSelf) {
        const uName = await userName(tx, ctx.userID);
        fireNotification('notifyBlogInvitationAccepted', {
          senderId: ctx.userID,
          senderName: uName,
          blogId: bId,
          blogTitle: blogContext.blogTitle,
          groupId: blogContext.groupId,
          ownerId: blogContext.ownerId,
        });
      } else {
        fireNotification('notifyBlogWriterApproved', {
          senderId: ctx.userID,
          recipientUserId: entryUserId,
          blogId: bId,
          blogTitle: blogContext.blogTitle,
          groupId: blogContext.groupId,
          ownerId: blogContext.ownerId,
        });
      }
    }

    if (args.role_id !== undefined && args.role_id !== oldEntry.role_id) {
      const newRole = args.role_id ? await tx.run(zql.role.where('id', args.role_id).one()) : null;

      fireNotification('notifyBloggerRoleChanged', {
        senderId: ctx.userID,
        recipientUserId: entryUserId,
        blogId: bId,
        blogTitle: blogContext.blogTitle,
        newRole: newRole?.name ?? 'Writer',
        groupId: blogContext.groupId,
        ownerId: blogContext.ownerId,
      });
    }
  }),

  deleteEntry: defineMutator(deleteBlogBloggerSchema, async ({ tx, ctx, args }) => {
    const entry = await tx.run(zql.blog_blogger.where('id', args.id).one());

    await mutators.blogs.deleteEntry.fn({ tx, ctx, args });

    if (!entry) return;

    const bId = entry.blog_id;
    const entryUserId = entry.user_id;
    const status = entry.status;
    const isSelf = ctx.userID === entryUserId;

    const [uName, blogContext] = await Promise.all([
      userName(tx, entryUserId),
      loadBlogNotificationContext(tx, bId),
    ]);

    if (isSelf) {
      if (status === 'requested') {
        fireNotification('notifyBlogRequestWithdrawn', {
          senderId: ctx.userID,
          senderName: uName,
          blogId: bId,
          blogTitle: blogContext.blogTitle,
          groupId: blogContext.groupId,
          ownerId: blogContext.ownerId,
        });
      } else if (status === 'invited') {
        fireNotification('notifyBlogInvitationDeclined', {
          senderId: ctx.userID,
          senderName: uName,
          blogId: bId,
          blogTitle: blogContext.blogTitle,
          groupId: blogContext.groupId,
          ownerId: blogContext.ownerId,
        });
      } else {
        fireNotification('notifyBlogWriterLeft', {
          senderId: ctx.userID,
          senderName: uName,
          blogId: bId,
          blogTitle: blogContext.blogTitle,
          groupId: blogContext.groupId,
          ownerId: blogContext.ownerId,
        });
      }
    } else {
      fireNotification('notifyBlogWriterRemoved', {
        senderId: ctx.userID,
        recipientUserId: entryUserId,
        blogId: bId,
        blogTitle: blogContext.blogTitle,
        groupId: blogContext.groupId,
        ownerId: blogContext.ownerId,
      });
    }
  }),

  update: defineMutator(updateBlogSchema, async ({ tx, ctx, args }) => {
    const previousBlog = await tx.run(zql.blog.where('id', args.id).one());

    await mutators.blogs.update.fn({ tx, ctx, args });

    if (!previousBlog) return;

    const hasProfileChanges =
      (args.title !== undefined && args.title !== previousBlog.title) ||
      (args.description !== undefined && args.description !== previousBlog.description) ||
      (args.date !== undefined && args.date !== previousBlog.date) ||
      (args.image_url !== undefined && args.image_url !== previousBlog.image_url) ||
      (args.video_url !== undefined && args.video_url !== previousBlog.video_url) ||
      (args.visibility !== undefined && args.visibility !== previousBlog.visibility);

    if (!hasProfileChanges) {
      return;
    }

    const blogContext = await loadBlogNotificationContext(tx, args.id);
    const notificationArgs = {
      senderId: ctx.userID,
      blogId: args.id,
      blogTitle: args.title ?? blogContext.blogTitle,
      groupId: blogContext.groupId,
      ownerId: blogContext.ownerId,
    };

    if (previousBlog.visibility !== 'public' && args.visibility === 'public') {
      fireNotification('notifyBlogPublished', notificationArgs);
      return;
    }

    fireNotification('notifyBlogUpdated', notificationArgs);
  }),

  delete: defineMutator(deleteBlogSchema, async ({ tx, ctx, args }) => {
    const blogContext = await loadBlogNotificationContext(tx, args.id);

    await mutators.blogs.delete.fn({ tx, ctx, args });

    fireNotification('notifyBlogDeleted', {
      senderId: ctx.userID,
      blogId: args.id,
      blogTitle: blogContext.blogTitle,
    });
  }),

  setSupportVote: defineMutator(setBlogSupportVoteSchema, async ({ tx, ctx, args }) => {
    const previous = await setBlogSupportVote(tx, ctx, args);
    await recomputeBlogCounters(tx, args.blog_id);
    if (args.vote !== 0 && args.vote !== previous) {
      await notifyBlogVote(tx, ctx.userID, args.blog_id, args.vote);
    }
  }),

  createSupportVote: defineMutator(createBlogSupportVoteSchema, async ({ tx, ctx, args }) => {
    await mutators.blogs.createSupportVote.fn({ tx, ctx, args });
    await recomputeBlogCounters(tx, args.blog_id);
    await notifyBlogVote(tx, ctx.userID, args.blog_id, args.vote ?? 1);
  }),

  updateSupportVote: defineMutator(updateBlogSupportVoteSchema, async ({ tx, ctx, args }) => {
    const vote = await tx.run(zql.blog_support_vote.where('id', args.id).one());
    await mutators.blogs.updateSupportVote.fn({ tx, ctx, args });
    if (vote?.blog_id) {
      await recomputeBlogCounters(tx, vote.blog_id);

      if (args.vote !== undefined && args.vote !== vote.vote) {
        await notifyBlogVote(tx, ctx.userID, vote.blog_id, args.vote ?? 1);
      }
    }
  }),

  deleteSupportVote: defineMutator(deleteBlogSupportVoteSchema, async ({ tx, ctx, args }) => {
    const vote = await tx.run(zql.blog_support_vote.where('id', args.id).one());
    await mutators.blogs.deleteSupportVote.fn({ tx, ctx, args });
    if (vote?.blog_id) {
      await recomputeBlogCounters(tx, vote.blog_id);
    }
  }),
};
