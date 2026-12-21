import { expect, test as publicTest, type Page } from '@playwright/test';

import { test } from './fixtures/test';
import { waitForAppReady } from './fixtures/readiness';

const emptyAiCatalog = {
  credentials: [],
  models: [],
};

async function mockAvailableAiCatalog(page: Page) {
  await page.route('**/api/ai/catalog', async route => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(emptyAiCatalog),
    });
  });
}

function aiCatalogErrorToast(page: Page) {
  return page
    .locator('[data-sonner-toast][data-type="error"]')
    .filter({ hasText: 'Failed to load AI settings.' });
}

function aiCredentialToast(page: Page, type: 'error' | 'success', text: string) {
  return page.locator(`[data-sonner-toast][data-type="${type}"]`).filter({ hasText: text });
}

async function waitForPwaController(page: Page) {
  await expect
    .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)), {
      timeout: 30_000,
    })
    .toBe(true);
}

publicTest.describe('PWA offline resilience', () => {
  publicTest.use({ storageState: { cookies: [], origins: [] } });

  publicTest(
    'serves a previously warmed route while offline @nightly @resilience @mobile',
    async ({ context, page }) => {
      await page.goto('/');
      await expect(page.locator('h1')).toBeVisible();
      await waitForPwaController(page);

      const signIn = page.getByRole('heading', { name: /Sign in to Polity|Bei Polity anmelden/ });
      const warmed = await page.goto('/auth/sign-in');
      expect(warmed?.fromServiceWorker()).toBe(true);
      await expect(signIn).toBeVisible();
      await page.goto('/');

      try {
        await context.setOffline(true);
        const cached = await page.goto('/auth/sign-in');
        expect(cached?.fromServiceWorker()).toBe(true);
        expect(cached?.ok()).toBe(true);
        await expect(signIn).toBeVisible();
      } finally {
        await context.setOffline(false);
      }
    }
  );

  publicTest(
    'explains an uncached offline route and retries the same address @nightly @resilience @mobile',
    async ({ context, page, isMobile }) => {
      const language = isMobile ? 'de' : 'en';
      if (isMobile) await page.setViewportSize({ width: 320, height: 640 });
      await page.addInitScript(preferredLanguage => {
        localStorage.setItem(
          'language-storage',
          JSON.stringify({ state: { language: preferredLanguage }, version: 1 })
        );
      }, language);

      await page.goto('/');
      await waitForPwaController(page);
      const home = await page.reload();
      expect(home?.fromServiceWorker()).toBe(true);
      await expect
        .poll(() =>
          page.evaluate(async () => {
            const settings = await caches.open('polity-settings-v1');
            return (await settings.match('/__polity/settings/language'))?.text();
          })
        )
        .toBe(language);

      const target = '/auth/sign-in?offline-retry=1#offline-retry';
      await context.setOffline(true);
      try {
        const offline = await page.goto(target);
        expect(offline?.fromServiceWorker()).toBe(true);
        expect(offline?.status()).toBe(503);
        await expect(page.locator('html')).toHaveAttribute('lang', language);
        await expect(
          page.getByRole('heading', {
            name: isMobile ? 'Polity ist derzeit offline.' : 'Polity is currently offline.',
          })
        ).toBeVisible();
        const retry = page.getByRole('link', { name: isMobile ? 'Erneut versuchen' : 'Try again' });
        await expect(retry).toBeVisible();
        if (isMobile) {
          expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
        } else {
          await page.keyboard.press('Tab');
          await expect(retry).toBeFocused();
        }

        await context.setOffline(false);
        if (isMobile) await retry.tap();
        else await page.keyboard.press('Enter');
        await expect(page).toHaveURL(url => `${url.pathname}${url.search}${url.hash}` === target);
        await expect(
          page.getByRole('heading', {
            name: isMobile ? 'Bei Polity anmelden' : 'Sign in to Polity',
          })
        ).toBeVisible();
      } finally {
        await context.setOffline(false);
      }
    }
  );
});

test.describe('authenticated recovery boundaries', () => {
  // API mocks must reach Playwright's routing layer. The dedicated PWA test above remains
  // outside this describe so its service worker stays enabled for the offline-cache contract.
  test.use({ serviceWorkers: 'block' });

  test('reports and recovers a Zero connection loss @nightly @resilience', async ({
    context,
    page,
  }) => {
    await page.goto('/home');
    await waitForAppReady(page);
    const marker = page.getByTestId('app-readiness');

    await context.setOffline(true);
    await expect
      .poll(() => marker.getAttribute('data-zero-connection'), {
        timeout: 30_000,
      })
      .toMatch(/connecting|disconnected/);

    await context.setOffline(false);
    await expect(marker).toHaveAttribute('data-zero-connection', 'connected', {
      timeout: 60_000,
    });
  });

  test('resilience.api.ai-catalog-recovery shows the error and recovers after reload @nightly @resilience', async ({
    e2eRun,
    page,
  }) => {
    let catalogAvailable = false;
    let failedRequests = 0;
    await page.route('**/api/ai/catalog', async route => {
      if (!catalogAvailable) {
        failedRequests += 1;
        await route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({ code: 'catalog_temporarily_unavailable' }),
        });
        return;
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(emptyAiCatalog),
      });
    });

    const failedCatalogResponse = page.waitForResponse(
      response =>
        new URL(response.url()).pathname === '/api/ai/catalog' && response.status() === 503
    );
    await page.goto(`/user/${e2eRun.actorId}/settings?tab=ai`);
    await failedCatalogResponse;
    await waitForAppReady(page);
    expect(failedRequests).toBeGreaterThan(0);
    const catalogError = aiCatalogErrorToast(page);
    await expect(catalogError).toHaveCount(1);
    await expect(catalogError).toBeVisible();

    catalogAvailable = true;
    const recoveredResponse = page.waitForResponse(
      response =>
        new URL(response.url()).pathname === '/api/ai/catalog' && response.status() === 200
    );
    await page.reload({ waitUntil: 'domcontentloaded' });
    await recoveredResponse;
    await waitForAppReady(page);

    await expect(page.locator('[data-tutorial-anchor="settings-ai-tools"]')).toBeVisible();
    await expect(page.locator('[data-tutorial-anchor="settings-ai-skills"]')).toBeVisible();
    await expect(aiCatalogErrorToast(page)).toHaveCount(0);
  });

  test('resilience.auth.group-offline-online-reconnect preserves the core view @nightly @resilience', async ({
    context,
    e2eRun,
    page,
    seed,
  }) => {
    expect(seed.userId).toBe(e2eRun.actorId);
    await page.goto(`/group/${seed.groupId}`);
    await waitForAppReady(page);

    const marker = page.getByTestId('app-readiness');
    const groupHeading = page.getByRole('heading', { name: seed.groupName, exact: true });
    await expect(groupHeading).toBeVisible();

    await context.setOffline(true);
    await expect
      .poll(() => marker.getAttribute('data-zero-connection'), { timeout: 30_000 })
      .toMatch(/connecting|disconnected/);
    await expect(groupHeading).toBeVisible();

    await context.setOffline(false);
    await expect(marker).toHaveAttribute('data-zero-connection', 'connected', {
      timeout: 60_000,
    });
    await expect(groupHeading).toBeVisible();
  });

  test('resilience.mutation.ai-credential-failure never reports a false success @nightly @resilience', async ({
    e2eRun,
    page,
  }) => {
    await mockAvailableAiCatalog(page);
    let failedRequest: { apiKey?: string; provider?: string } | undefined;
    await page.route('**/api/ai/credentials', async route => {
      failedRequest = route.request().postDataJSON() as {
        apiKey?: string;
        provider?: string;
      };
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ code: 'credential_store_unavailable' }),
      });
    });

    await page.goto(`/user/${e2eRun.actorId}/settings?tab=ai`);
    await waitForAppReady(page);
    await expect(page.locator('[data-tutorial-anchor="settings-byoc"]')).toBeVisible();

    const providerCard = page.locator(
      '[data-slot="card"]:has(> [data-slot="card-header"] h3:text-is("OpenAI"))'
    );
    const apiKeyInput = providerCard.locator('#ai-provider-openai');
    const saveButton = providerCard.locator('[data-action-id="users.ai.credential.save"]');
    await expect(providerCard).toHaveCount(1);
    await apiKeyInput.fill('rs1-key-must-remain-unsaved');
    await expect(saveButton).toHaveAccessibleName('Save key');
    await saveButton.click();

    await expect(aiCredentialToast(page, 'error', 'Failed to save API key')).toBeVisible();
    await expect(apiKeyInput).toHaveValue('rs1-key-must-remain-unsaved');
    await expect(aiCredentialToast(page, 'success', 'API key saved')).toHaveCount(0);
    expect(failedRequest).toEqual({
      apiKey: 'rs1-key-must-remain-unsaved',
      provider: 'openai',
    });
  });

  test('resilience.route.agenda-deep-link-reload restores the same seeded item @nightly @resilience', async ({
    e2eRun,
    page,
    seed,
  }) => {
    expect(seed.userId).toBe(e2eRun.actorId);
    const deepLink = `/event/${seed.eventId}/agenda/${seed.agendaItemId}`;

    await page.goto(deepLink);
    await waitForAppReady(page);
    const agendaHeading = page.getByRole('heading', {
      name: seed.agendaItemTitle,
      exact: true,
    });
    await expect(agendaHeading).toBeVisible();

    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(page);
    await expect(page).toHaveURL(new RegExp(`${deepLink}$`));
    await expect(agendaHeading).toBeVisible();
  });
});
