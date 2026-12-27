import { createHash } from 'node:crypto';
import type { Page, Route } from '@playwright/test';
import { fromCrossJSON, toCrossJSONAsync } from 'seroval';
import type { SubscriptionData } from '../../../src/features/payments/ui/SubscriptionStatusView';

const billingFunctions = {
  'stripe-subscription-status': 'stripeSubscriptionStatusFn',
  'stripe-create-checkout': 'stripeCreateCheckoutFn',
  'stripe-repair-checkout-session': 'stripeRepairCheckoutSessionFn',
  'stripe-create-portal': 'stripeCreatePortalFn',
  'stripe-reconcile-customer': 'stripeReconcileCustomerFn',
  'stripe-cancel-subscription': 'stripeCancelSubscriptionFn',
} as const;

type BillingFunction = keyof typeof billingFunctions;
type BillingRequest = Record<string, unknown>;

function billingFunctionIds(name: BillingFunction) {
  // TanStack emits a module descriptor in Vite development and a deterministic ID in builds.
  const file = `src/server/${name}.ts`;
  const functionName = `${billingFunctions[name]}_createServerFn_handler`;
  return [
    Buffer.from(
      JSON.stringify({ file: `/${file}?tss-serverfn-split`, export: functionName })
    ).toString('base64url'),
    createHash('sha256').update(`${file}--${functionName}`).digest('hex'),
  ];
}

async function respond(route: Route, result: unknown) {
  await route.fulfill({
    json: await toCrossJSONAsync({ result }),
    headers: { 'x-tss-serialized': 'true' },
  });
}

export async function installPaymentBoundaryFakes(page: Page, settingsUrl: URL) {
  const checkout = 'https://checkout.stripe.test/session/e2e';
  const portal = 'https://billing.stripe.test/portal';
  const sessionId = 'cs_test_local_completed';
  const subscriptionId = 'sub_test_local';
  const complete = `${settingsUrl.href}&success=true&session_id=${sessionId}`;
  const cancel = `${settingsUrl.href}&canceled=true`;
  const portalReturn = `${settingsUrl.href}&billing_return=true`;
  const calls = new Map<BillingFunction, BillingRequest[]>();
  let plan: BillingRequest | undefined;
  let scheduled = false;
  let statusRequests = 0;
  let checkoutShouldFail = false;
  let portalShouldFail = false;
  let reconciliationShouldFail = false;
  let reconciliationResponse: Promise<void> | undefined;
  let statusResponse: Promise<boolean> | undefined;
  const status = (): SubscriptionData => {
    if (!plan) {
      return {
        hasCustomer: false,
        hasSubscription: false,
        subscription: null,
        allSubscriptions: [],
        payments: [],
      };
    }
    const subscription = {
      id: subscriptionId,
      status: 'active',
      amount: Number(plan.amount ?? (plan.plan === 'running' ? 200 : 1000)),
      currency: 'eur',
      interval: 'month',
      currentPeriodStart: '2026-12-01T12:00:00Z',
      currentPeriodEnd: '2027-01-01T12:00:00Z',
      cancelAtPeriodEnd: scheduled,
    };
    return {
      hasCustomer: true,
      hasSubscription: true,
      subscription,
      allSubscriptions: [
        { ...subscription, createdAt: subscription.currentPeriodStart, canceledAt: null },
      ],
      payments: [
        {
          id: 'in_test_local',
          amount: subscription.amount,
          currency: subscription.currency,
          status: 'paid',
          createdAt: subscription.currentPeriodStart,
          paidAt: subscription.currentPeriodStart,
        },
      ],
    };
  };

  const functions = new Map<string, BillingFunction>();
  for (const name of Object.keys(billingFunctions) as BillingFunction[]) {
    for (const id of billingFunctionIds(name)) functions.set(id, name);
  }
  await page.route('**/_serverFn/**', async route => {
    const request = route.request();
    const name = functions.get(new URL(request.url()).pathname.split('/').at(-1) ?? '');
    if (!name) return route.fallback();
    const body = request.postDataJSON() as { t: Parameters<typeof fromCrossJSON>[0] };
    const { data } = fromCrossJSON(body.t, { plugins: [] }) as { data: BillingRequest };
    calls.set(name, [...(calls.get(name) ?? []), data]);

    switch (name) {
      case 'stripe-subscription-status':
        statusRequests += 1;
        if (statusResponse && !(await statusResponse)) return route.abort('failed');
        return respond(route, status());
      case 'stripe-create-checkout':
        if (checkoutShouldFail) {
          checkoutShouldFail = false;
          return route.abort('failed');
        }
        return respond(route, { url: checkout });
      case 'stripe-repair-checkout-session':
        plan = calls.get('stripe-create-checkout')?.at(-1);
        return respond(route, status());
      case 'stripe-create-portal':
        if (portalShouldFail) {
          portalShouldFail = false;
          return route.abort('failed');
        }
        return respond(route, { url: portal });
      case 'stripe-reconcile-customer':
        if (reconciliationShouldFail) {
          reconciliationShouldFail = false;
          return route.abort('failed');
        }
        await reconciliationResponse;
        return respond(route, status());
      case 'stripe-cancel-subscription':
        scheduled = true;
        return respond(route, { success: true });
    }
  });
  await page.route(checkout, route =>
    route.fulfill({
      contentType: 'text/html',
      body: `<main><h1>Local Stripe checkout</h1><a href="${complete.replaceAll('&', '&amp;')}">Complete test payment</a><a href="${cancel.replaceAll('&', '&amp;')}">Cancel test payment</a></main>`,
    })
  );
  await page.route(portal, route =>
    route.fulfill({
      contentType: 'text/html',
      body: `<main><h1>Local Stripe billing portal</h1><a href="${portalReturn.replaceAll('&', '&amp;')}">Return to Polity</a></main>`,
    })
  );

  return {
    calls,
    sessionId,
    subscriptionId,
    get statusRequests() {
      return statusRequests;
    },
    setStatusResponse: (response: Promise<boolean> | undefined) => {
      statusResponse = response;
    },
    setActivePlan: (name: 'running' | 'development') => {
      plan = { plan: name };
    },
    setReconciliationResponse: (response: Promise<void>) => {
      reconciliationResponse = response;
    },
    failNextCheckout: () => {
      checkoutShouldFail = true;
    },
    failNextPortal: () => {
      portalShouldFail = true;
    },
    failNextReconciliation: () => {
      reconciliationShouldFail = true;
    },
  };
}
