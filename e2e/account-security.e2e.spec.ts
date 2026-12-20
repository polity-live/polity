import type { BrowserContext } from '@playwright/test';

import { ALPHA_WARNING_SESSION_KEY } from '@/features/shared/constants';

import { expect, test } from './fixtures/test';
import { signInThroughUi } from './fixtures/auth-flow-page';
import { db, e2eBaseUrl } from './fixtures/db';

const inbucketUrl = process.env.INBUCKET_URL ?? 'http://127.0.0.1:54324';

async function latestSecurityCode(email: string) {
  const mailpitResponse = await fetch(
    `${inbucketUrl}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`
  );
  if (mailpitResponse.ok) {
    const result = (await mailpitResponse.json()) as {
      messages?: { Snippet?: string; Subject?: string; To?: { Address?: string }[] }[];
    };
    const message = result.messages?.find(item =>
      item.To?.some(recipient => recipient.Address === email)
    );
    const code = `${message?.Subject ?? ''} ${message?.Snippet ?? ''}`.match(/\b\d{6}\b/)?.[0];
    if (code) return code;
  }

  const mailbox = email.split('@')[0];
  const listResponse = await fetch(`${inbucketUrl}/api/v1/mailbox/${mailbox}`);
  if (!listResponse.ok) return null;
  const messages = (await listResponse.json()) as { id?: string }[];
  const id = messages.at(0)?.id;
  if (!id) return null;
  const messageResponse = await fetch(`${inbucketUrl}/api/v1/mailbox/${mailbox}/${id}`);
  if (!messageResponse.ok) return null;
  const message = (await messageResponse.json()) as { body?: { text?: string }; text?: string };
  return (message.body?.text ?? message.text ?? '').match(/\b\d{6}\b/)?.[0] ?? null;
}

async function passwordResetLink(email: string) {
  const search = await fetch(
    `${inbucketUrl}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`
  );
  if (!search.ok) return null;
  const results = (await search.json()) as {
    messages?: { ID: string; Subject: string; To: { Address: string }[] }[];
  };
  const reset = results.messages?.find(
    message =>
      /reset your polity password|setze dein polity-passwort zurück/i.test(message.Subject) &&
      message.To.some(recipient => recipient.Address === email)
  );
  if (!reset) return null;
  const response = await fetch(`${inbucketUrl}/api/v1/message/${reset.ID}`);
  if (!response.ok) return null;
  const message = (await response.json()) as { HTML?: string };
  for (const match of message.HTML?.matchAll(/href="(https?:\/\/[^"\s]+)"/g) ?? []) {
    const url = new URL(match[1].replaceAll('&amp;', '&'));
    if (
      url.protocol === 'http:' &&
      ['localhost', '127.0.0.1'].includes(url.hostname) &&
      url.port === '54321' &&
      url.pathname === '/auth/v1/verify' &&
      url.searchParams.get('type') === 'recovery'
    ) {
      return url.href;
    }
  }
  return null;
}

async function mockCurrencyApi(context: BrowserContext) {
  await context.route('**/api/currency/currencies', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ currencies: ['EUR', 'GBP', 'JPY', 'USD'], source: 'test' }),
    })
  );
  await context.route('**/api/currency/rates', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ rates: [] }),
    })
  );
}

test('globally revokes sessions when the password changes @nightly @agent1-promotion', async ({
  browser,
  page,
  e2eUser,
}) => {
  const newPassword = `${e2eUser.password}-changed`;
  let secondaryContext: BrowserContext | undefined;
  const countSessions = async () => {
    const [row] = await db()`
      select count(*)::int as count from auth.sessions where user_id = ${e2eUser.id}::uuid
    `;
    return row?.count ?? 0;
  };

  try {
    secondaryContext = await browser.newContext({ baseURL: e2eBaseUrl() });
    await secondaryContext.addInitScript(alphaWarningSessionKey => {
      window.sessionStorage.setItem(alphaWarningSessionKey, 'true');
    }, ALPHA_WARNING_SESSION_KEY);
    await mockCurrencyApi(secondaryContext);
    const secondaryPage = await secondaryContext.newPage();
    await secondaryPage.goto('/auth/sign-in');
    await signInThroughUi(secondaryPage, e2eUser);
    await expect.poll(countSessions).toBeGreaterThanOrEqual(2);

    await page.goto(`/user/${e2eUser.id}/settings?tab=passwords`);
    await page.locator('#account-password').fill(newPassword);
    await page.locator('#account-password-confirm').fill(newPassword);
    await page
      .locator('form[data-action-id="users.account.password.submit"]')
      .getByRole('button', { name: /update account password/i })
      .click();
    await page.locator('#current-account-password').fill(e2eUser.password);
    await page
      .locator('form[data-action-id="users.security-confirmation.submit"]')
      .getByRole('button', { name: /confirm/i })
      .click();

    let code: string | null = null;
    await expect
      .poll(
        async () => {
          code = await latestSecurityCode(e2eUser.email);
          return code;
        },
        { timeout: 30_000 }
      )
      .not.toBeNull();
    if (!code) throw new Error('Security verification code was not delivered.');
    await page.locator('#account-verification-code').fill(code);
    await page
      .locator('form[data-action-id="users.security-confirmation.submit"]')
      .getByRole('button', { name: /confirm/i })
      .click();

    await expect(page).toHaveURL(/\/auth\/sign-in/);
    await expect.poll(countSessions).toBe(0);
    await secondaryPage.reload({ waitUntil: 'domcontentloaded' });
    await expect(secondaryPage).toHaveURL(/\/auth\/sign-in/, { timeout: 30_000 });

    const signInForm = page.locator('form[data-action-id="auth.sign-in.submit.password"]');
    await signInForm.locator('#email').fill(e2eUser.email);
    await signInForm.locator('#password').fill(e2eUser.password);
    await signInForm.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(
      signInForm.getByText(/invalid email or password|invalid login credentials/i)
    ).toBeVisible();
    await expect(page).toHaveURL(/\/auth\/sign-in/);

    await signInThroughUi(
      page,
      { ...e2eUser, password: newPassword },
      new RegExp(`/user/${e2eUser.id}/settings$`)
    );
    await expect(page.getByRole('tab', { name: 'Account & Passwords' })).toBeVisible();
  } finally {
    await secondaryContext?.close().catch(() => undefined);
    // The e2eRun fixture deletes this test's account and all of its sessions.
  }
});

test.describe('password recovery', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('resets the password from the email and signs in again @nightly @mobile', async ({
    e2eUser,
    page,
  }) => {
    test.setTimeout(240_000);
    await page.goto('/auth/sign-in');
    await expect(page.getByTestId('app-hydration')).toHaveAttribute('data-state', 'hydrated', {
      timeout: 60_000,
    });
    await page.locator('[data-action-id="auth.sign-in.navigate.forgot-password"]').click();
    const forgot = page.locator('form[data-action-id="auth.forgot-password.submit.reset"]');
    await forgot.locator('#email').fill(e2eUser.email);
    await forgot.getByRole('button', { name: /send reset link/i }).click();
    await expect(page.getByRole('heading', { name: /check your email/i })).toBeVisible();

    let link: string | null = null;
    await expect
      .poll(
        async () => {
          link = await passwordResetLink(e2eUser.email);
          return link != null;
        },
        { timeout: 30_000 }
      )
      .toBe(true);
    if (!link) throw new Error('The local recovery email did not contain a reset link.');
    await page.goto(link);
    await expect(page).toHaveURL(/\/auth\/reset-password(?:\?|$)/, { timeout: 45_000 });

    const reset = page.locator('form[data-action-id="auth.reset-password.submit.password"]');
    const password = `${e2eUser.password}-recovered`;
    await reset.locator('#reset-password').fill(password);
    await reset.locator('#reset-password-confirm').fill(`${password}-mistyped`);
    await reset.locator('button[type="submit"]').click();
    await expect(reset.getByRole('alert')).toContainText(/passwords do not match/i);
    await reset.locator('#reset-password-confirm').fill(password);
    await reset.locator('button[type="submit"]').click();
    await expect(page).toHaveURL(/\/auth\/sign-in(?:\?|$)/, { timeout: 45_000 });

    const signIn = page.locator('form[data-action-id="auth.sign-in.submit.password"]');
    await signIn.locator('#email').fill(e2eUser.email);
    await signIn.locator('#password').fill(e2eUser.password);
    await signIn.locator('button[type="submit"]').click();
    await expect(signIn.getByText('Invalid email or password', { exact: true })).toBeVisible();
    await signInThroughUi(page, { ...e2eUser, password });
  });
});
