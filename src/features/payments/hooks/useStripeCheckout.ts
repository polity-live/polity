import { useState, useEffect, useEffectEvent, useRef } from 'react';
import { useNavigate, useRouter, useSearch } from '@tanstack/react-router';
import { toast } from '@/features/shared/ui/ui/sonner';
import { stripeCreateCheckoutFn } from '@/server/stripe-create-checkout';
import { stripeCancelSubscriptionFn } from '@/server/stripe-cancel-subscription';
import { stripeRepairCheckoutSessionFn } from '@/server/stripe-repair-checkout-session';
import { stripeCreatePortalFn } from '@/server/stripe-create-portal';
import { stripeReconcileCustomerFn } from '@/server/stripe-reconcile-customer';
import { translate as translateText } from '@/features/shared/hooks/use-translation';
import { majorToMinor } from '@/features/shared/logic/currency';
import { useAuth } from '@/providers/auth-provider';
import {
  splitStripeRedirectSearch,
  type StripeRedirectAction,
  type StripeRedirectSearch,
} from '@/features/payments/logic/stripeRedirectSearch';

// Co-located types
export interface UseStripeCheckoutOptions {
  userId: string | undefined;
  onSubscriptionChange?: () => void;
}

export interface UseStripeCheckoutReturn {
  isCheckoutLoading: boolean;
  isReconciling: boolean;
  handleSubscribe: (plan: 'running' | 'development') => Promise<void>;
  handleCustomAmount: (euros: number) => Promise<void>;
  handleCancelSubscription: (subscriptionId: string) => Promise<void>;
  handleManageBilling: () => Promise<void>;
}

function getRedirectKey(action: StripeRedirectAction) {
  if (action.type === 'none') return null;
  return action.type === 'checkout-success'
    ? `success:${action.sessionId ?? 'missing'}`
    : action.type;
}

export function useStripeCheckout({
  userId,
  onSubscriptionChange,
}: UseStripeCheckoutOptions): UseStripeCheckoutReturn {
  const navigate = useNavigate();
  const router = useRouter();
  const searchParams = useSearch({ strict: false }) as StripeRedirectSearch;
  const { session } = useAuth();
  const [isCheckoutLoading, setIsCheckoutLoading] = useState(false);
  const handledRedirectRef = useRef<string | null>(null);
  const { action } = splitStripeRedirectSearch(searchParams);
  const isReconciling = action.type === 'checkout-success' || action.type === 'billing-return';

  const getAuthHeaders = () => {
    if (!session?.access_token) {
      toast.error(translateText('generated.inline.0976_checkout_error_6173a608'));
      return null;
    }

    return { Authorization: `Bearer ${session.access_token}` };
  };

  const finishReconciliation = useEffectEvent(
    (pathname: string, redirectKey: string, wasCheckout: boolean, synchronized: boolean) => {
      const current = router.state.location;
      if (current.pathname !== pathname) return;
      const latest = splitStripeRedirectSearch(current.search);
      if (getRedirectKey(latest.action) !== redirectKey) return;

      if (synchronized) {
        toast.success(
          translateText(
            wasCheckout
              ? 'generated.inline.0973_subscription_successful_thank_you_for_your_su_5b3118fb'
              : 'features.payments.billing.synced'
          )
        );
      } else {
        toast.error(translateText('features.payments.billing.syncFailed'));
      }
      onSubscriptionChange?.();
      void navigate({
        to: pathname,
        search: latest.remainingSearch,
        hash: current.hash,
        resetScroll: false,
        replace: true,
      });
    }
  );

  // Repair checkout redirects and reconcile changes made in the Stripe portal.
  useEffect(() => {
    const { action, remainingSearch } = splitStripeRedirectSearch(searchParams);
    const redirectKey = getRedirectKey(action);
    if (!redirectKey) {
      handledRedirectRef.current = null;
      return;
    }
    const { pathname } = router.state.location;
    const handledKey = `${pathname}:${redirectKey}`;
    if (handledRedirectRef.current === handledKey) return;

    if (action.type === 'checkout-success' || action.type === 'billing-return') {
      if (!session?.access_token) return;
      handledRedirectRef.current = handledKey;

      void (async () => {
        let synchronized = false;
        try {
          if (action.type === 'checkout-success' && action.sessionId) {
            await stripeRepairCheckoutSessionFn({
              data: { sessionId: action.sessionId, userId },
              headers: { Authorization: `Bearer ${session.access_token}` },
            });
          } else {
            await stripeReconcileCustomerFn({
              data: { userId },
              headers: { Authorization: `Bearer ${session.access_token}` },
            });
          }
          synchronized = true;
        } catch (error) {
          console.error('Stripe reconciliation failed:', error);
        }
        finishReconciliation(
          pathname,
          redirectKey,
          action.type === 'checkout-success',
          synchronized
        );
      })();
    } else if (action.type === 'checkout-canceled') {
      handledRedirectRef.current = handledKey;

      toast.info(
        translateText(
          'generated.inline.0974_subscription_canceled_you_can_subscribe_anyti_7b8dd755'
        )
      );
      // Clear the query param to prevent duplicate toasts
      navigate({ to: pathname, search: remainingSearch, replace: true });
    }
  }, [searchParams, navigate, router, session?.access_token, userId]);

  const handleSubscribe = async (plan: 'running' | 'development') => {
    const headers = getAuthHeaders();
    if (!headers) return;

    setIsCheckoutLoading(true);
    try {
      const data = await stripeCreateCheckoutFn({
        data: { plan, userId },
        headers,
      });

      if (data.url) {
        window.location.href = data.url;
      } else {
        toast.error(
          translateText('generated.inline.0975_failed_to_create_checkout_session_abc0e04f')
        );
      }
    } catch (error) {
      toast.error(translateText('generated.inline.0976_checkout_error_6173a608'));
      console.error('Checkout error:', error);
    } finally {
      setIsCheckoutLoading(false);
    }
  };

  const handleCustomAmount = async (euros: number) => {
    if (euros <= 0) return;
    const headers = getAuthHeaders();
    if (!headers) return;

    setIsCheckoutLoading(true);
    try {
      const data = await stripeCreateCheckoutFn({
        data: { plan: 'custom', amount: majorToMinor(euros, 'EUR'), userId },
        headers,
      });

      if (data.url) {
        window.location.href = data.url;
      } else {
        toast.error(
          translateText('generated.inline.0975_failed_to_create_checkout_session_abc0e04f')
        );
      }
    } catch (error) {
      toast.error(translateText('generated.inline.0976_checkout_error_6173a608'));
      console.error('Checkout error:', error);
    } finally {
      setIsCheckoutLoading(false);
    }
  };

  const handleCancelSubscription = async (subscriptionId: string) => {
    if (!subscriptionId) return;
    const headers = getAuthHeaders();
    if (!headers) return;

    setIsCheckoutLoading(true);
    try {
      const data = await stripeCancelSubscriptionFn({
        data: { subscriptionId },
        headers,
      });

      if (data.success) {
        await stripeReconcileCustomerFn({
          data: { userId },
          headers,
        });
        toast.success(translateText('features.payments.plans.cancellationScheduled'));
        onSubscriptionChange?.();
      } else {
        toast.error(translateText('generated.inline.0978_failed_to_cancel_subscription_9291c45e'));
      }
    } catch (error) {
      toast.error(translateText('generated.inline.0978_failed_to_cancel_subscription_9291c45e'));
      console.error('Cancel error:', error);
    } finally {
      setIsCheckoutLoading(false);
    }
  };

  const handleManageBilling = async () => {
    const headers = getAuthHeaders();
    if (!headers) return;

    setIsCheckoutLoading(true);
    try {
      const data = await stripeCreatePortalFn({
        data: {},
        headers,
      });
      if (data.url) {
        window.location.href = data.url;
      } else {
        toast.error(translateText('features.payments.billing.portalError'));
      }
    } catch (error) {
      toast.error(translateText('features.payments.billing.portalError'));
      console.error('Billing portal error:', error);
    } finally {
      setIsCheckoutLoading(false);
    }
  };

  return {
    isCheckoutLoading,
    isReconciling,
    handleSubscribe,
    handleCustomAmount,
    handleCancelSubscription,
    handleManageBilling,
  };
}
