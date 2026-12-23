import { useCallback, useEffect, useRef, useState } from 'react';
import { stripeSubscriptionStatusFn } from '@/server/stripe-subscription-status';
import { useAuth } from '@/providers/auth-provider';
import { localizeAppError } from '@/features/shared/errors/app-error';
import type { SubscriptionData as BillingStatusData } from '../ui/SubscriptionStatusView';

// Co-located types
export interface SubscriptionData {
  id: string;
  amount: number;
  status: string;
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
}

export interface UseSubscriptionManagementOptions {
  userId: string | undefined;
}

export interface UseSubscriptionManagementReturn {
  activeSubscription: SubscriptionData | null;
  hasStripeCustomer: boolean;
  isLoading: boolean;
  statusData: BillingStatusData | null;
  statusError: string | null;
  fetchSubscription: () => Promise<void>;
  isPlanActive: (amount: number) => boolean;
  hasCustomPlan: () => boolean;
  getActivePlanAmount: () => number;
}

type BillingStatus =
  | { userId: string; state: 'loading' }
  | { userId: string; state: 'ready'; data: BillingStatusData }
  | { userId: string; state: 'error'; error: string };

export function useSubscriptionManagement({
  userId,
}: UseSubscriptionManagementOptions): UseSubscriptionManagementReturn {
  const [status, setStatus] = useState<BillingStatus | null>(null);
  const activeRequest = useRef<AbortController | null>(null);
  const { session } = useAuth();

  const fetchSubscription = useCallback(async () => {
    if (!userId || !session?.access_token) return;

    activeRequest.current?.abort();
    const request = new AbortController();
    activeRequest.current = request;
    setStatus({ userId, state: 'loading' });
    try {
      const data = await stripeSubscriptionStatusFn({
        data: { userId },
        headers: { Authorization: `Bearer ${session.access_token}` },
        signal: request.signal,
      });
      if (!request.signal.aborted) setStatus({ userId, state: 'ready', data });
    } catch (error) {
      if (request.signal.aborted) return;
      console.error('Failed to fetch subscription:', error);
      setStatus({ userId, state: 'error', error: localizeAppError(error, { logUnknown: false }) });
    } finally {
      if (activeRequest.current === request) activeRequest.current = null;
    }
  }, [session?.access_token, userId]);

  // Fetch active subscription on mount and when userId changes
  useEffect(() => {
    if (!userId || !session?.access_token) {
      setStatus(null);
      return;
    }
    void fetchSubscription();
    return () => activeRequest.current?.abort();
  }, [fetchSubscription, session?.access_token, userId]);

  const currentStatus = status?.userId === userId ? status : null;
  const statusData = currentStatus?.state === 'ready' ? currentStatus.data : null;
  const activeSubscription = statusData?.subscription ?? null;

  // Helper to check if a plan is currently active
  const isPlanActive = (amount: number): boolean => {
    if (!activeSubscription) return false;
    return activeSubscription.amount === amount;
  };

  // Helper to check if user has a custom plan (not the fixed EUR plans)
  const hasCustomPlan = (): boolean => {
    if (!activeSubscription) return false;
    return activeSubscription.amount !== 200 && activeSubscription.amount !== 1000;
  };

  // Helper to get the active plan amount (0 for free, otherwise the subscription amount)
  const getActivePlanAmount = (): number => {
    if (!activeSubscription) return 0; // Free plan
    return activeSubscription.amount;
  };

  return {
    activeSubscription,
    hasStripeCustomer: statusData?.hasCustomer ?? false,
    isLoading: !!userId && (!currentStatus || currentStatus.state === 'loading'),
    statusData,
    statusError: currentStatus?.state === 'error' ? currentStatus.error : null,
    fetchSubscription,
    isPlanActive,
    hasCustomPlan,
    getActivePlanAmount,
  };
}
