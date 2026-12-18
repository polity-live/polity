import { defineMutator } from '@rocicorp/zero';
import { rows, sqlTransaction } from '@/server/transaction';
import { mutators } from '../mutators';
import { zql } from '../schema';
import { fireNotification } from '../server-notify';
import { requireAuthenticated } from '../rbac/authorize';
import {
  groupName,
  eventTitle,
  amendmentTitle,
  blogTitle,
  recomputeAmendmentCounters,
  recomputeBlogCounters,
  recomputeEventCounters,
  recomputeGroupCounters,
  recomputeUserCounters,
  userName,
} from '../server-helpers';
import { createSubscriberSchema, deleteSubscriberSchema } from '../network/schema';
import { createLinkSchema, deleteLinkSchema } from './schema';
import { assertCanViewSubscriptionTarget } from './shared-mutators';

/** Server-only mutators — override the shared mutators with additional server-side logic (e.g. notifications). */
export const commonServerMutators = {
  subscribe: defineMutator(createSubscriberSchema, async ({ tx, ctx, args }) => {
    requireAuthenticated(tx, ctx, { action: 'create', resource: 'notifications' });
    const sql = sqlTransaction(tx);
    const relationship = [
      ctx.userID,
      args.user_id,
      args.group_id,
      args.amendment_id,
      args.event_id,
      args.blog_id,
    ];
    // Let a competing request commit before checking the relationship in a new statement.
    await sql.query(
      `select pg_advisory_xact_lock(hashtextextended(
         jsonb_build_array('subscriber', $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6::uuid)::text,
         0
       ))`,
      relationship
    );
    const [existing] = await rows(
      sql,
      `select id from public.subscriber
        where subscriber_id = $1::uuid
          and user_id is not distinct from $2::uuid
          and group_id is not distinct from $3::uuid
          and amendment_id is not distinct from $4::uuid
          and event_id is not distinct from $5::uuid
          and blog_id is not distinct from $6::uuid
        limit 1`,
      relationship
    );
    if (existing) {
      await assertCanViewSubscriptionTarget(tx, ctx, args);
      return;
    }
    await mutators.common.subscribe.fn({ tx, ctx, args });

    const senderName = await userName(tx, ctx.userID);

    if (args.user_id) await recomputeUserCounters(tx, args.user_id);
    if (args.group_id) await recomputeGroupCounters(tx, args.group_id);
    if (args.event_id) await recomputeEventCounters(tx, args.event_id);
    if (args.amendment_id) await recomputeAmendmentCounters(tx, args.amendment_id);
    if (args.blog_id) await recomputeBlogCounters(tx, args.blog_id);

    if (args.group_id) {
      const gName = await groupName(tx, args.group_id);
      fireNotification('notifyGroupNewSubscriber', {
        senderId: ctx.userID,
        senderName,
        groupId: args.group_id,
        groupName: gName,
      });
    } else if (args.event_id) {
      const eTitle = await eventTitle(tx, args.event_id);
      fireNotification('notifyEventNewSubscriber', {
        senderId: ctx.userID,
        senderName,
        eventId: args.event_id,
        eventTitle: eTitle,
      });
    } else if (args.amendment_id) {
      const aTitle = await amendmentTitle(tx, args.amendment_id);
      fireNotification('notifyAmendmentNewSubscriber', {
        senderId: ctx.userID,
        senderName,
        amendmentId: args.amendment_id,
        amendmentTitle: aTitle,
      });
    } else if (args.blog_id) {
      const [bTitle, blogRow, ownerRelation] = await Promise.all([
        blogTitle(tx, args.blog_id),
        tx.run(zql.blog.where('id', args.blog_id).one()),
        tx.run(zql.blog_blogger.where('blog_id', args.blog_id).where('status', 'owner').one()),
      ]);
      fireNotification('notifyBlogNewSubscriber', {
        senderId: ctx.userID,
        senderName,
        blogId: args.blog_id,
        blogTitle: bTitle,
        groupId: blogRow?.group_id ?? undefined,
        ownerId: ownerRelation?.user_id ?? undefined,
      });
    } else if (args.user_id && args.user_id !== ctx.userID) {
      await fireNotification('notifyNewFollower', {
        senderId: ctx.userID,
        senderName,
        recipientUserId: args.user_id,
      });
    }
  }),

  unsubscribe: defineMutator(deleteSubscriberSchema, async ({ tx, ctx, args }) => {
    const subscription = await tx.run(zql.subscriber.where('id', args.id).one());

    await mutators.common.unsubscribe.fn({ tx, ctx, args });

    if (!subscription) return;

    if (subscription.user_id) await recomputeUserCounters(tx, subscription.user_id);
    if (subscription.group_id) await recomputeGroupCounters(tx, subscription.group_id);
    if (subscription.event_id) await recomputeEventCounters(tx, subscription.event_id);
    if (subscription.amendment_id) await recomputeAmendmentCounters(tx, subscription.amendment_id);
    if (subscription.blog_id) await recomputeBlogCounters(tx, subscription.blog_id);
  }),

  createLink: defineMutator(createLinkSchema, async ({ tx, ctx, args }) => {
    await mutators.common.createLink.fn({ tx, ctx, args });

    if (args.group_id) {
      const gName = await groupName(tx, args.group_id);
      fireNotification('notifyLinkAdded', {
        senderId: ctx.userID,
        groupId: args.group_id,
        groupName: gName,
        linkTitle: args.label?.trim() || args.url || 'Link',
      });
    }
  }),

  deleteLink: defineMutator(deleteLinkSchema, async ({ tx, ctx, args }) => {
    const linkRow = await tx.run(zql.link.where('id', args.id).one());

    await mutators.common.deleteLink.fn({ tx, ctx, args });

    if (linkRow?.group_id) {
      const gName = await groupName(tx, linkRow.group_id);
      fireNotification('notifyLinkRemoved', {
        senderId: ctx.userID,
        groupId: linkRow.group_id,
        groupName: gName,
        linkTitle: linkRow.label?.trim() || linkRow.url || 'Link',
      });
    }
  }),
};
