import type { Locator } from '@playwright/test';
import { expect, test } from './fixtures/test';
import { installPaymentBoundaryFakes } from './fixtures/domains/payments';
import { waitForAppReady } from './fixtures/readiness';

test.use({ serviceWorkers: 'block' });

test('opens checkout and the billing portal from settings and synchronizes a completed plan @nightly @mobile', async ({
  baseURL,
  e2eUser,
  isMobile,
  page,
}) => {
  test.setTimeout(210_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const activate = (item: Locator) => (isMobile ? item.tap() : item.click());
  const settings = new URL(`/user/${e2eUser.id}/settings?tab=subscriptions`, baseURL);
  const billing = await installPaymentBoundaryFakes(page, settings);
  billing.failNextCheckout();
  billing.failNextPortal();
  await page.goto(settings.href, { waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);

  const chooseRunning = page.locator('[data-action-id="payments.plan.running.select"]');
  const chooseDevelopment = page.locator('[data-action-id="payments.plan.development.select"]');
  const chooseCustom = page.locator('[data-action-id="payments.plan.custom.select"]');
  const manage = page.getByRole('button', { name: 'Manage payments' });
  const toasts = page.locator('[data-sonner-toast]');
  await expect(page.getByText('No subscription found', { exact: false })).toBeVisible();
  await expect(manage).toHaveCount(0);
  await activate(chooseRunning);
  await expect(toasts.getByText('Checkout error', { exact: true })).toBeVisible();
  await expect(chooseDevelopment).toBeEnabled();

  await activate(chooseDevelopment);
  await expect(page.getByRole('heading', { name: 'Local Stripe checkout' })).toBeVisible();
  await activate(page.getByRole('link', { name: 'Cancel test payment' }));
  await expect(toasts.getByText('Subscription canceled. You can subscribe anytime.')).toBeVisible({
    timeout: 30_000,
  });
  await expect(page).toHaveURL(settings.href);

  const customAmount = page.getByRole('textbox', { name: 'Monthly amount in EUR' });
  await expect(chooseCustom).toBeDisabled();
  await customAmount.fill('17');
  await activate(chooseCustom);
  await expect(page.getByRole('heading', { name: 'Local Stripe checkout' })).toBeVisible();
  expect(billing.calls.get('stripe-create-checkout')).toEqual([
    { plan: 'running', userId: e2eUser.id },
    { plan: 'development', userId: e2eUser.id },
    { plan: 'custom', amount: 1700, userId: e2eUser.id },
  ]);
  await activate(page.getByRole('link', { name: 'Complete test payment' }));
  await expect(toasts.getByText(/Subscription successful/)).toBeVisible({ timeout: 30_000 });
  await expect(page).toHaveURL(settings.href);
  await expect(chooseCustom).toHaveText('Active');
  await expect(page.getByText('Payment History', { exact: true })).toBeVisible();
  expect(billing.calls.get('stripe-repair-checkout-session')).toEqual([
    { sessionId: billing.sessionId, userId: e2eUser.id },
  ]);

  await activate(manage);
  await expect(toasts.getByText('The customer portal could not be opened.')).toBeVisible();
  await activate(manage);
  await expect(page.getByRole('heading', { name: 'Local Stripe billing portal' })).toBeVisible();
  await activate(page.getByRole('link', { name: 'Return to Polity' }));
  await expect(toasts.getByText('Billing data has been updated.')).toBeVisible({ timeout: 30_000 });
  await expect(page).toHaveURL(settings.href);
  await expect(chooseCustom).toHaveText('Active');
  expect(billing.calls.get('stripe-create-portal')).toEqual([{}, {}]);

  await activate(page.getByRole('button', { name: 'Switch to Free' }));
  await expect(
    toasts.getByText(/Your switch to Free at the end of the billing period/)
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Change scheduled' })).toBeDisabled();
  await expect(chooseCustom).toHaveText('Active');
  expect(billing.calls.get('stripe-cancel-subscription')).toEqual([
    { subscriptionId: billing.subscriptionId },
  ]);
  expect(billing.calls.get('stripe-reconcile-customer')).toEqual([
    { userId: e2eUser.id },
    { userId: e2eUser.id },
  ]);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('button', { name: 'Change scheduled' })).toBeDisabled({
    timeout: 30_000,
  });
  await expect(page.getByText(/Your subscription will cancel on/)).toBeVisible();
});

test('waits for billing status and recovers when the first status request fails @nightly @mobile', async ({
  baseURL,
  e2eUser,
  isMobile,
  page,
}) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const settings = new URL(`/user/${e2eUser.id}/settings?tab=subscriptions`, baseURL);
  const billing = await installPaymentBoundaryFakes(page, settings);
  let releaseStatus!: (success: boolean) => void;
  billing.setStatusResponse(
    new Promise<boolean>(resolve => {
      releaseStatus = resolve;
    })
  );
  await page.goto(settings.href, { waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  await expect.poll(() => billing.statusRequests, { timeout: 30_000 }).toBeGreaterThan(0);

  const free = page.locator('[data-action-id="payments.plan.free.select"]');
  const running = page.locator('[data-action-id="payments.plan.running.select"]');
  try {
    await expect(running).toBeHidden({ timeout: 5000 });
    await expect(free).toBeHidden();
  } finally {
    releaseStatus(false);
  }
  await expect(page.getByText('Failed to load subscription data')).toBeVisible();
  await expect(running).toBeHidden();
  billing.setStatusResponse(undefined);
  const retry = page.getByRole('button', { name: 'Retry' });
  await expect(retry).toHaveAttribute('data-action-id', 'payments.subscription.status.retry');
  await expect(retry).toBeEnabled();
  if (isMobile) {
    await retry.tap();
  } else {
    await retry.focus();
    await expect(retry).toBeFocused();
    await page.keyboard.press('Enter');
  }
  await expect(free).toHaveText('Active');
  await expect(running).toBeEnabled();
  expect(billing.statusRequests).toBe(2);
});

test('returns from a canceled checkout to the subscriptions tab @nightly @mobile', async ({
  page,
  e2eUser,
}) => {
  const settings = `/user/${e2eUser.id}/settings`;
  await page.goto(`${settings}?tab=subscriptions&canceled=true`);
  const cancellation = page
    .locator('[data-sonner-toast]')
    .getByText('Subscription canceled. You can subscribe anytime.', { exact: true });

  await expect(cancellation).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('tab', { name: 'Subscriptions', selected: true })).toBeVisible();
  await expect(page).toHaveURL(url => url.search === '?tab=subscriptions');
});

test('reports a failed synchronization after returning from the billing portal @pr @mobile', async ({
  baseURL,
  e2eUser,
  page,
}) => {
  const settings = new URL(`/user/${e2eUser.id}/settings?tab=subscriptions`, baseURL);
  const billing = await installPaymentBoundaryFakes(page, settings);
  billing.failNextReconciliation();
  const portalReturn = new URL(settings);
  portalReturn.searchParams.set('billing_return', 'true');
  await page.goto(portalReturn.href);

  const notifications = page.getByRole('region', { name: /Notifications/i });
  const failure = notifications.getByText('Billing data could not be updated.', { exact: true });
  const success = notifications.getByText('Billing data has been updated.', { exact: true });
  await expect(failure).toBeVisible({ timeout: 30_000 });
  await expect(success).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Subscriptions', selected: true })).toBeVisible();
  await expect(page).toHaveURL(settings.href);
  expect(billing.calls.get('stripe-reconcile-customer')).toEqual([{ userId: e2eUser.id }]);

  await page.goto(portalReturn.href);
  await expect(success).toBeVisible({ timeout: 30_000 });
  await expect(failure).toHaveCount(0);
  await expect(page).toHaveURL(settings.href);
  expect(billing.calls.get('stripe-reconcile-customer')).toHaveLength(2);
});

test('waits for the portal plan change and preserves the tab selected while billing updates @nightly @mobile', async ({
  baseURL,
  e2eUser,
  isMobile,
  page,
}) => {
  test.setTimeout(180_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const activate = (item: Locator) => (isMobile ? item.tap() : item.press('Enter'));
  const settings = new URL(`/user/${e2eUser.id}/settings?tab=subscriptions`, baseURL);
  const billing = await installPaymentBoundaryFakes(page, settings);
  billing.setActivePlan('running');
  let finishReconciliation!: () => void;
  billing.setReconciliationResponse(
    new Promise<void>(resolve => {
      finishReconciliation = resolve;
    })
  );

  const running = page.locator('[data-action-id="payments.plan.running.select"]');
  const development = page.locator('[data-action-id="payments.plan.development.select"]');
  const manage = page.getByRole('button', { name: 'Manage payments' });
  const appearance = page.getByRole('tab', { name: 'Appearance' });
  await page.goto(settings.href, { waitUntil: 'domcontentloaded' });
  await expect(running).toHaveText('Active', { timeout: 40_000 });
  try {
    await activate(manage);
    await activate(page.getByRole('link', { name: 'Return to Polity' }));
    await expect.poll(() => billing.calls.get('stripe-reconcile-customer')?.length).toBe(1);
    await expect.soft(running).toBeHidden({ timeout: 5000 });
    await expect.soft(development).toBeHidden({ timeout: 5000 });
    await expect.soft(manage).toBeHidden({ timeout: 5000 });
    await expect
      .soft(page.getByRole('status').filter({ hasText: 'Updating billing data…' }))
      .toBeVisible({ timeout: 5000 });
    await activate(appearance);
    await expect(appearance).toHaveAttribute('aria-selected', 'true');
    billing.setActivePlan('development');
  } finally {
    finishReconciliation();
  }

  await expect(page.getByText('Billing data has been updated.')).toBeVisible();
  await expect(page).toHaveURL(url => url.search === '?tab=preferences', { timeout: 10_000 });
  await expect(appearance).toHaveAttribute('aria-selected', 'true');
  await activate(page.getByRole('tab', { name: 'Subscriptions' }));
  await expect(development).toHaveText('Active');
  await expect(running).toBeEnabled();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(development).toHaveText('Active', { timeout: 30_000 });
  expect(billing.calls.get('stripe-reconcile-customer')).toEqual([{ userId: e2eUser.id }]);
});

test('shows a synchronization failure after checkout and preserves the subscriptions tab @nightly @mobile', async ({
  page,
  e2eUser,
}) => {
  const settings = `/user/${e2eUser.id}/settings`;
  const rejectedSession = 'cs_test_local_reconciliation_failure';
  let observedReconciliation = false;
  await page.route('**/_serverFn/**', route => {
    if (!route.request().postData()?.includes(rejectedSession)) return route.fallback();
    observedReconciliation = true;
    return route.abort('failed');
  });

  await page.goto(`${settings}?tab=subscriptions&success=true&session_id=${rejectedSession}`);
  const notifications = page.getByRole('region', { name: /Notifications/i });
  await expect(notifications.getByText('Billing data could not be updated.')).toBeVisible({
    timeout: 30_000,
  });
  expect(observedReconciliation).toBe(true);
  await expect(notifications.getByText(/Subscription successful/)).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Subscriptions', selected: true })).toBeVisible();
  await expect(page).toHaveURL(url => url.search === '?tab=subscriptions');
});
