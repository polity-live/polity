import { useState, useEffect, useRef } from 'react';
import { useGroupSubscribers } from '@/zero/groups/useGroupState';
import { useCommonActions } from '@/zero/common/useCommonActions';
import { useAuth } from '@/providers/auth-provider';
import { toast } from '@/features/shared/ui/ui/sonner';
import { trackServerFinalization, waitForClientApply } from '@/zero/mutate-with-server-check';
import { translate as translateText } from '@/features/shared/hooks/use-translation';
import { reportAppTutorialAction } from '@/features/app-tutorial/events';
import type {
  ProjectedSubscriptionState,
  SubscriptionRowState,
} from '@/features/search/types/projected-card-state';

/**
 * Hook to handle group subscription functionality
 * @param targetGroupId - The ID of the group to subscribe/unsubscribe
 */
export function useSubscribeGroup(
  targetGroupId?: string,
  projectedState?: ProjectedSubscriptionState
) {
  const { user: authUser } = useAuth();
  const { subscribe: subscribeAction, unsubscribe: unsubscribeAction } = useCommonActions();
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [subscriberCount, setSubscriberCount] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const optimisticTargetRef = useRef<boolean | null>(null);
  const createdSubscriptionIdRef = useRef<string | null>(null);

  // Get group + subscribers from facade
  const {
    subscriberCount: persistedSubscriberCount,
    subscribers: subscribersData,
    isLoading: queriedSubscriptionLoading,
  } = useGroupSubscribers(projectedState ? undefined : targetGroupId);
  const subscriptionLoading = projectedState?.isLoading ?? queriedSubscriptionLoading;

  const projectedSubscriptions = projectedState?.subscriptions ?? [];
  const subscriptionData = {
    subscribers: (projectedState
      ? projectedSubscriptions
      : subscribersData || []) as readonly SubscriptionRowState[],
  };
  const resolvedPersistedSubscriberCount =
    projectedState?.subscriberCount ?? persistedSubscriberCount;
  const resolvedIsSubscribed =
    projectedState && optimisticTargetRef.current === null
      ? Boolean(
          authUser?.id &&
          subscriptionData.subscribers.some(
            sub => sub.subscriber_id === authUser.id || sub.subscriber_user?.id === authUser.id
          )
        )
      : isSubscribed;

  // Update subscription state when data changes
  useEffect(() => {
    const subscribers = subscriptionData.subscribers;

    // Check if the current user is subscribed by looking for their ID in the subscriber list
    const subscribed = authUser?.id
      ? subscribers.some(
          sub => sub.subscriber_id === authUser.id || sub.subscriber_user?.id === authUser.id
        )
      : false;

    if (optimisticTargetRef.current !== null) {
      // Only clear optimistic state once DB data matches expected state
      if (subscribed === optimisticTargetRef.current) {
        optimisticTargetRef.current = null;
        createdSubscriptionIdRef.current = null;
        setSubscriberCount(resolvedPersistedSubscriberCount ?? subscribers.length);
      }
      return;
    }

    setIsSubscribed(subscribed);
    setSubscriberCount(resolvedPersistedSubscriberCount ?? subscribers.length);
  }, [
    subscriptionData,
    authUser?.id,
    targetGroupId,
    subscriptionLoading,
    resolvedPersistedSubscriberCount,
  ]);

  // Subscribe to a group
  const subscribe = async () => {
    if (projectedState?.isLoading || isLoading) return;
    if (!authUser?.id || !targetGroupId) {
      return;
    }

    // Prevent duplicate subscriptions
    const existing = subscriptionData.subscribers.find(
      sub => sub.subscriber_id === authUser.id || sub.subscriber_user?.id === authUser.id
    );
    if (existing) return;

    // Optimistic update
    optimisticTargetRef.current = true;
    setIsSubscribed(true);
    setSubscriberCount(prev => prev + 1);
    setIsLoading(true);
    try {
      const subscriptionId = crypto.randomUUID();
      createdSubscriptionIdRef.current = subscriptionId;

      const result = subscribeAction({
        id: subscriptionId,
        user_id: null,
        group_id: targetGroupId,
        amendment_id: null,
        event_id: null,
        blog_id: null,
      });
      trackServerFinalization(result, {
        onSuccess: () =>
          reportAppTutorialAction({
            type: 'mutation',
            event: 'subscriber.created',
          }),
      });
      await waitForClientApply(result);

      toast.success(
        translateText('generated.inline.0591_successfully_subscribed_to_group_41ad056a')
      );
    } catch (error) {
      // Revert optimistic update
      optimisticTargetRef.current = null;
      createdSubscriptionIdRef.current = null;
      setIsSubscribed(false);
      setSubscriberCount(prev => prev - 1);
      console.error('Failed to subscribe to group:', error);
      toast.error(
        translateText(
          'generated.inline.0592_failed_to_subscribe_to_group_please_try_again_c1b543c3'
        )
      );
    } finally {
      setIsLoading(false);
    }
  };

  // Unsubscribe from a group
  const unsubscribe = async () => {
    if (projectedState?.isLoading || isLoading) return;
    if (!authUser?.id || !targetGroupId) {
      return;
    }

    const subscribers = subscriptionData.subscribers;
    let subsToDelete = subscribers.filter(
      sub => sub.subscriber_id === authUser.id || sub.subscriber_user?.id === authUser.id
    );

    // Fallback: if reactive query hasn't caught up, use stored subscription ID
    if (subsToDelete.length === 0 && createdSubscriptionIdRef.current) {
      subsToDelete = [{ id: createdSubscriptionIdRef.current } as (typeof subscribers)[0]];
    }

    if (subsToDelete.length === 0) {
      return;
    }

    // Optimistic update
    optimisticTargetRef.current = false;
    setIsSubscribed(false);
    setSubscriberCount(prev => Math.max(0, prev - subsToDelete.length));
    setIsLoading(true);
    try {
      await Promise.all(
        subsToDelete.map(sub => waitForClientApply(unsubscribeAction({ id: sub.id })))
      );
      createdSubscriptionIdRef.current = null;
      toast.success(
        translateText('generated.inline.0593_successfully_unsubscribed_from_group_bfd0fdc2')
      );
    } catch (error) {
      // Revert optimistic update
      optimisticTargetRef.current = null;
      setIsSubscribed(true);
      setSubscriberCount(prev => prev + subsToDelete.length);
      console.error('Failed to unsubscribe from group:', error);
      toast.error(
        translateText(
          'generated.inline.0594_failed_to_unsubscribe_from_group_please_try_a_9b183de8'
        )
      );
    } finally {
      setIsLoading(false);
    }
  };

  // Toggle subscribe/unsubscribe
  const toggleSubscribe = async () => {
    if (projectedState?.isLoading || isLoading) return;
    if (resolvedIsSubscribed) {
      await unsubscribe();
    } else {
      await subscribe();
    }
  };

  return {
    isSubscribed: resolvedIsSubscribed,
    subscriberCount:
      projectedState && optimisticTargetRef.current === null
        ? (resolvedPersistedSubscriberCount ?? subscriptionData.subscribers.length)
        : subscriberCount,
    isLoading: Boolean(projectedState?.isLoading) || isLoading,
    subscribe,
    unsubscribe,
    toggleSubscribe,
    canSubscribe: !!authUser?.id && !!targetGroupId,
  };
}
