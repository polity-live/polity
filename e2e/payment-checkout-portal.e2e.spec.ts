import { expect, test } from './fixtures/test';
import { installPaymentBoundaryFakes } from './fixtures/domains/payments';

test('uses a local Stripe checkout and opens the synchronized portal @nightly', async ({
  page,
}) => {
  const ledger = await installPaymentBoundaryFakes(page);
  await page.goto('/pricing');
  await expect(page.locator('body')).toBeVisible();

  await page.goto('https://checkout.stripe.test/session/e2e');
  await expect(page.getByRole('heading', { name: 'Local Stripe checkout' })).toBeVisible();
  await page.getByRole('link', { name: 'Open billing portal' }).click();
  await expect(page.getByRole('heading', { name: 'Local Stripe billing portal' })).toBeVisible();
  await expect(page.getByText('Subscription active')).toBeVisible();
  expect(ledger).toEqual({ checkoutVisits: 1, portalVisits: 1 });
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
