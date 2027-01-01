import { expect, test } from './fixtures/test';
import { signInThroughUi, signOutThroughUserMenu } from './fixtures/auth-flow-page';
import { waitForAppReady } from './fixtures/readiness';

test.describe('session lifecycle', () => {
  // Let Playwright hold the logout request even when WebKit has a service worker.
  test.use({ serviceWorkers: 'block' });

  test('signs in, reloads a protected page and signs out @pr @critical @acceptance @agent1-promotion', async ({
    page,
    e2eUser,
  }) => {
    await page.goto('/notifications');
    await waitForAppReady(page);
    await page.reload();
    await waitForAppReady(page);

    // Hold the real logout request until we verify that the old session cannot
    // expose a sign-in form which its eventual removal would remount and clear.
    let logoutIntercepted = false;
    let releaseLogout!: () => void;
    const logoutReleased = new Promise<void>(resolve => (releaseLogout = resolve));
    const logoutUrl = /\/auth\/v1\/logout(?:\?|$)/;
    await page.route(logoutUrl, async route => {
      logoutIntercepted = true;
      await logoutReleased;
      await route.continue();
    });
    const signOut = signOutThroughUserMenu(page);
    try {
      await expect.poll(() => logoutIntercepted).toBe(true);
      await expect(page).toHaveURL(/\/notifications$/);
      await expect(page.locator('form[data-action-id="auth.sign-in.submit.password"]')).toHaveCount(
        0
      );
    } finally {
      releaseLogout();
      await signOut;
      await page.unroute(logoutUrl);
    }
    await signInThroughUi(page, e2eUser, '/home');
    await page.goto('/notifications');
    await waitForAppReady(page);
    await expect(page).toHaveURL(/\/notifications$/);
    await signOutThroughUserMenu(page);
  });
});

test.describe('German password controls', () => {
  test.use({ locale: 'de-DE', storageState: { cookies: [], origins: [] } });

  test('returns the sign-in form in the initial response @nightly @mobile', async ({ request }) => {
    const response = await request.get('/auth/sign-in');
    expect(response.ok()).toBe(true);
    expect(await response.text()).toContain('data-action-id="auth.sign-in.submit.password"');
  });

  test('names password visibility actions in the selected language @pr @mobile', async ({
    page,
  }) => {
    await page.goto('/auth/sign-in');
    await expect(page.locator('html')).toHaveAttribute('lang', 'de', { timeout: 45_000 });
    await expect(page.getByRole('heading', { name: 'Bei Polity anmelden' })).toBeVisible();
    const password = page.locator('#password');
    const show = page.getByRole('button', { name: 'Passwort anzeigen', exact: true });
    const hide = page.getByRole('button', { name: 'Passwort ausblenden', exact: true });

    await expect(password).toHaveAttribute('type', 'password');
    await expect(show).toBeVisible();
    await show.press('Enter');
    await expect(password).toHaveAttribute('type', 'text');
    await hide.press('Enter');
    await expect(password).toHaveAttribute('type', 'password');

    await page.locator('[data-action-id="auth.sign-in.navigate.sign-up"]').click();
    await expect(page.locator('#confirm-password')).toHaveAttribute('type', 'password');
    await expect(show).toHaveCount(2);
  });

  test('pastes an email code into any digit field on a narrow screen @nightly @mobile', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await page.route('**/auth/v1/verify', route =>
      route.fulfill({ status: 403, json: { code: 'otp_expired', msg: 'Expired test code' } })
    );
    await page.goto('/auth/verify?email=detailed-ui%40example.test');
    await expect(page.getByTestId('app-hydration')).toHaveAttribute('data-state', 'hydrated', {
      timeout: 45_000,
    });
    const digits = page.getByRole('group', { name: 'Bestätigungscode' }).getByRole('textbox');
    await expect(digits).toHaveCount(6);
    const thirdDigit = page.getByRole('textbox', { name: 'Ziffer 3', exact: true });
    await thirdDigit.focus();
    const [submission] = await Promise.all([
      page.waitForRequest(request => new URL(request.url()).pathname === '/auth/v1/verify'),
      thirdDigit.evaluate(input => {
        const data = new DataTransfer();
        data.setData('text/plain', '429 516');
        input.dispatchEvent(
          new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data })
        );
      }),
    ]);

    expect(submission.postDataJSON()).toMatchObject({ token: '429516' });
    await expect(page.getByRole('alert')).toContainText(/ungültig|abgelaufen/i);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  });
});
