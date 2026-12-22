import { appErrorHttpBody } from '@/features/shared/errors/app-error';
import { expect, test } from './fixtures/test';
import { installCommunicationBoundaryFakes } from './fixtures/domains/communications';
import { waitForAppReady } from './fixtures/readiness';

test('subscribes, sends a local test push, and unsubscribes @nightly @mobile', async ({
  page,
  e2eUser,
}) => {
  const ledger = await installCommunicationBoundaryFakes(page);
  await page.goto(`/user/${e2eUser.id}/notification-settings`);
  const result = await page.evaluate(async () => {
    const subscription = await fetch('/api/push/subscription', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ endpoint: 'https://push.test/local', auth: 'auth', p256dh: 'p256dh' }),
    });
    const delivery = await fetch('/api/push/test', { method: 'POST' });
    const unsubscribe = await fetch('/api/push/subscription', { method: 'DELETE' });
    return {
      subscribed: subscription.ok,
      delivered: delivery.ok,
      unsubscribed: unsubscribe.ok,
    };
  });
  expect(result).toEqual({ subscribed: true, delivered: true, unsubscribed: true });
  expect(ledger).toMatchObject({ pushSubscriptions: 2, pushDeliveries: 1 });
});

test.describe('push subscription settings with local delivery', () => {
  test.use({ serviceWorkers: 'block' });
  test.skip(
    !process.env.E2E_LOCAL_PUSH_BROWSER,
    'Requires the local app with a configured push public key.'
  );

  test('enables push, waits for delivery, and disables push through the settings UI @nightly @mobile', async ({
    page,
    e2eUser,
  }) => {
    const subscriptionCalls: { method: string; deviceId?: string }[] = [];
    const scheduledDevices: string[] = [];
    const deliveryChecks = new Map<string, number>();
    await page.route('**/api/push/subscription', route => {
      const request = route.request();
      const { deviceId } = request.postDataJSON() as { deviceId?: string };
      subscriptionCalls.push({ method: request.method(), deviceId });
      return route.fulfill({ json: { subscription: null } });
    });
    await page.route('**/api/push/test', route => {
      const { deviceId } = route.request().postDataJSON() as { deviceId: string };
      scheduledDevices.push(deviceId);
      return route.fulfill({ json: { jobId: String(scheduledDevices.length), status: 'pending' } });
    });
    await page.route('**/api/push/test/*', route => {
      const request = route.request();
      const jobId = new URL(request.url()).pathname.split('/').at(-1)!;
      const isDeliveryCheck = request.method() === 'POST';
      const count = (deliveryChecks.get(jobId) ?? 0) + Number(isDeliveryCheck);
      if (isDeliveryCheck) deliveryChecks.set(jobId, count);
      if (jobId === '2' && count >= 2) {
        return route.fulfill({ status: 503, json: appErrorHttpBody('push_operation_failed') });
      }
      return route.fulfill({
        json: { jobId, status: count >= 3 ? 'sent' : 'processing' },
      });
    });
    await page.addInitScript(() => {
      let permission: NotificationPermission = 'default';
      let subscription: {
        endpoint: string;
        options: { applicationServerKey: BufferSource };
        toJSON: () => PushSubscriptionJSON;
        unsubscribe: () => Promise<boolean>;
      } | null = null;
      Object.defineProperties(Notification, {
        permission: { get: () => permission },
        requestPermission: {
          value: async () => {
            permission = 'granted';
            return permission;
          },
        },
      });
      const registration = {
        active: { state: 'activated' },
        pushManager: {
          getSubscription: async () => subscription,
          subscribe: async ({ applicationServerKey }: { applicationServerKey: BufferSource }) => {
            subscription = {
              endpoint: 'https://push.test/local',
              options: { applicationServerKey },
              toJSON: () => ({ keys: { auth: 'test-auth', p256dh: 'test-key' } }),
              unsubscribe: async () => {
                subscription = null;
                return true;
              },
            };
            return subscription;
          },
        },
      };
      Object.defineProperties(navigator.serviceWorker, {
        getRegistration: { value: async () => registration },
        ready: { value: Promise.resolve(registration) },
      });
    });

    await page.goto(`/user/${e2eUser.id}/notification-settings`);
    await waitForAppReady(page);
    const toggle = page.locator('[data-action-id="notifications.push.toggle.settings"]');
    const send = page.getByRole('button', { name: 'Send test' });
    await expect(send).toBeDisabled();
    await expect(toggle).toHaveAccessibleName('Activate notifications');
    await toggle.click();
    await expect(toggle).toHaveAccessibleName('Notifications active');
    const registeredDevice = subscriptionCalls.find(call => call.method === 'PUT')?.deviceId;
    expect(registeredDevice).toBeTruthy();

    await send.click();
    await expect(send).toBeDisabled();
    await expect(page.getByText('Test is waiting to be sent')).toBeVisible();
    await expect(
      page.getByRole('status').filter({ hasText: 'Test is being processed' })
    ).toBeVisible({ timeout: 15_000 });
    await expect(send).toBeDisabled();
    await expect(page.getByText('Test sent successfully')).toBeVisible({ timeout: 20_000 });
    await expect(send).toBeEnabled();
    expect(scheduledDevices).toEqual([registeredDevice]);
    expect(deliveryChecks.get('1')).toBe(3);

    await send.click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Test is being processed' })
    ).toBeVisible({ timeout: 15_000 });
    await expect(send).toBeDisabled();
    await expect(page.getByRole('status').filter({ hasText: 'Test failed' })).toContainText(
      'The push notification operation could not be completed.',
      { timeout: 15_000 }
    );
    await expect(send).toBeEnabled();
    expect(deliveryChecks.get('2')).toBe(2);

    await send.click();
    await expect(page.getByText('Test sent successfully')).toBeVisible({ timeout: 20_000 });
    expect(scheduledDevices).toEqual([registeredDevice, registeredDevice, registeredDevice]);
    expect(deliveryChecks.get('3')).toBe(3);

    const callsBeforeDisable = subscriptionCalls.length;
    await toggle.click();
    await expect(toggle).toHaveAccessibleName('Activate notifications');
    await expect(send).toBeDisabled();
    expect(subscriptionCalls.slice(callsBeforeDisable)).toContainEqual({
      method: 'DELETE',
      deviceId: registeredDevice,
    });
  });
});
