import { waitForAppReady } from './fixtures/readiness';
import { expect, test } from './fixtures/test';

test('serves the installable app assets and handles the browser install prompt @pr', async ({
  e2eUser,
  page,
  request,
}) => {
  await page.goto('/user/' + e2eUser.id + '/settings?tab=preferences');
  await waitForAppReady(page);

  const manifestLink = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(manifestLink).toBeTruthy();
  const response = await request.get(manifestLink!);
  expect(response.ok()).toBe(true);
  const manifest = await response.json();
  expect(manifest).toMatchObject({
    short_name: 'Polity',
    display: 'standalone',
    start_url: '/',
  });
  const icon = manifest.icons.find((entry: { sizes: string }) => entry.sizes === '512x512');
  expect(icon).toBeTruthy();
  const image = await request.get(icon.src);
  expect(image.ok()).toBe(true);
  expect(image.headers()['content-type']).toContain('image/png');

  await expect
    .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)), {
      timeout: 30_000,
    })
    .toBe(true);

  // The application owns the UI, while Chromium's native dialog is outside the page.
  await page.evaluate(() => {
    const install = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: async () => {
        sessionStorage.setItem('test-install-prompt-opened', 'true');
        window.dispatchEvent(new Event('appinstalled'));
      },
      userChoice: Promise.resolve({ outcome: 'accepted', platform: 'web' }),
    });
    window.dispatchEvent(install);
  });
  const install = page.locator('[data-action-id="pwa.install-panel.install"]');
  await expect(install).toBeVisible();
  await install.click();
  await expect
    .poll(() => page.evaluate(() => sessionStorage.getItem('test-install-prompt-opened')))
    .toBe('true');
  await expect(page.getByText('Installed', { exact: true })).toBeVisible();
  await expect(install).toHaveCount(0);
});
