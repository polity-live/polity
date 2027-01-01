import { ALPHA_WARNING_SESSION_KEY } from '@/features/shared/constants';
import type { BrowserContext } from '@playwright/test';

import { expect, test } from './fixtures/test';
import { signInThroughUi } from './fixtures/auth-flow-page';
import { db } from './fixtures/db';
import { waitForAppReady } from './fixtures/readiness';

test('refreshes the app installation status in the browser tab @pr @mobile', async ({
  e2eUser,
  isMobile,
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'getInstalledRelatedApps', {
      configurable: true,
      value: async () =>
        document.documentElement.dataset.qaPolityUninstalled ? [] : [{ platform: 'webapp' }],
    });
  });

  await page.goto(`/user/${e2eUser.id}/settings?tab=preferences`);
  await waitForAppReady(page);
  const manifestLink = page.locator('link[rel="manifest"]');
  await expect(manifestLink).toHaveAttribute('href', '/api/pwa/manifest?lang=en');
  const manifestResponse = await page.request.get('/api/pwa/manifest?lang=en');
  expect(manifestResponse.ok()).toBe(true);
  expect(manifestResponse.headers()['content-type']).toContain('application/manifest+json');
  const manifest = await manifestResponse.json();
  expect(manifest.related_applications).toContainEqual({
    platform: 'webapp',
    id: new URL(manifest.id, manifestResponse.url()).href,
    url: '/api/pwa/manifest?lang=en',
  });

  const installed = page.getByText('Polity is installed', { exact: true });
  const install = page.getByRole('button', { name: 'Install Polity', exact: true });
  await expect(installed).toBeVisible();
  await expect(install).toHaveCount(0);

  await page.evaluate(() => {
    document.documentElement.dataset.qaPolityUninstalled = 'true';
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(installed).toHaveCount(0);

  // Headless Chromium does not expose a system install dialog in CI.
  await page.evaluate(() => {
    const prompt = new Event('beforeinstallprompt', { cancelable: true });
    Object.defineProperty(prompt, 'prompt', { value: async () => ({ outcome: 'accepted' }) });
    Object.defineProperty(prompt, 'userChoice', {
      value: Promise.resolve({ outcome: 'accepted' }),
    });
    window.dispatchEvent(prompt);
  });
  await expect(install).toBeEnabled();
  if (isMobile) await install.tap();
  else await install.press('Enter');
  await expect(installed).toBeVisible();
  await expect(install).toHaveCount(0);
});

async function closeContextWithin(context: BrowserContext | undefined, timeoutMs = 5_000) {
  if (!context) return;

  await new Promise<void>(resolve => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(finish, timeoutMs);
    void context.close().then(finish, finish);
  });
}

test('keeps language and theme through a fresh authenticated session @pr @mobile @agent1-promotion', async ({
  browser,
  isMobile,
  page,
  e2eUser,
}) => {
  test.setTimeout(240_000);
  const viewport = { width: 320, height: 740 };
  if (isMobile) await page.setViewportSize(viewport);
  const sql = db();
  const [original] = await sql<{ language: string; theme: string }[]>`
    select language, theme
    from public.user_preference
    where user_id = ${e2eUser.id}::uuid
  `;
  const settings = `/user/${e2eUser.id}/settings?tab=preferences`;
  let resumedContext: Awaited<ReturnType<typeof browser.newContext>> | undefined;

  try {
    await page.goto(settings);
    await waitForAppReady(page);
    await expect(
      page.locator('[data-action-id="users.appearance.theme.select"][aria-pressed="true"]')
    ).toBeVisible();
    const languageTrigger = page.locator('[data-action-id="navigation.language.popover.open"]');
    await languageTrigger.evaluate(element =>
      element.scrollIntoView({ block: 'center', inline: 'nearest' })
    );
    await expect(languageTrigger).toBeInViewport();
    if (isMobile) {
      await languageTrigger.tap();
    } else {
      await languageTrigger.hover();
      await languageTrigger.click();
    }
    await expect(languageTrigger).toHaveAttribute('aria-expanded', 'true');
    const languagePopover = page.locator('[data-slot="popover-content"]').filter({ visible: true });
    await expect(languagePopover).toHaveAttribute('data-state', 'open');
    await languageTrigger.press('Escape');
    await expect(languagePopover).toHaveCount(0);
    await expect(languageTrigger).toBeFocused();
    await languageTrigger.press('Enter');
    await expect(languagePopover).toHaveAttribute('data-state', 'open');
    const germanOption = languagePopover.locator(
      '[data-action-id="navigation.language.popover.german"]'
    );
    await expect(germanOption).toBeVisible();
    await germanOption.click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');
    await page.locator('[data-action-id="navigation.theme.dark.select"]').click();
    await expect(page.locator('html')).toHaveClass(/dark/);

    await expect
      .poll(async () => {
        const [row] = await sql<{ language: string; theme: string }[]>`
          select language, theme
          from public.user_preference
          where user_id = ${e2eUser.id}::uuid
        `;
        return row;
      })
      .toEqual({ language: 'de', theme: 'dark' });

    resumedContext = await browser.newContext({
      baseURL: new URL(page.url()).origin,
      storageState: { cookies: [], origins: [] },
      ...(isMobile ? { viewport, isMobile: true, hasTouch: true } : {}),
    });
    await resumedContext.addInitScript(alphaWarningSessionKey => {
      window.sessionStorage.setItem(alphaWarningSessionKey, 'true');
    }, ALPHA_WARNING_SESSION_KEY);
    await resumedContext.route('**/api/currency/currencies', route =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ currencies: ['EUR', 'GBP', 'JPY', 'USD'], source: 'test' }),
      })
    );
    await resumedContext.route('**/api/currency/rates', route =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ rates: [] }),
      })
    );
    const resumedPage = await resumedContext.newPage();
    await resumedPage.goto('/auth/sign-in');
    await signInThroughUi(resumedPage, e2eUser);
    await resumedPage.goto(settings);
    await waitForAppReady(resumedPage);

    await expect(resumedPage.locator('html')).toHaveClass(/dark/);
    await expect(resumedPage.locator('html')).toHaveAttribute('lang', 'de');
    await expect(
      resumedPage.locator('[data-action-id="navigation.language.popover.open"]')
    ).toContainText('🇩🇪', { timeout: 35_000 });
  } finally {
    await closeContextWithin(resumedContext);
    if (original) {
      await sql`
        update public.user_preference
        set language = ${original.language}, theme = ${original.theme}, updated_at = now()
        where user_id = ${e2eUser.id}::uuid
      `;
    }
  }
});
