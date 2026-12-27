import type { BrowserContext, Locator } from '@playwright/test';

import { ALPHA_WARNING_SESSION_KEY } from '@/features/shared/constants';

import { expect, test } from './fixtures/test';
import { signInThroughUi, signOutThroughUserMenu } from './fixtures/auth-flow-page';
import { db, e2eBaseUrl } from './fixtures/db';
import { waitForAppReady } from './fixtures/readiness';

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

const authEmailSubjects = {
  recovery: /reset your polity password|setze dein polity-passwort zurück/i,
  email_change:
    /confirm your new email address for polity|bestätige deine neue e-mail-adresse für polity/i,
};

async function localAuthEmailLink(email: string, type: keyof typeof authEmailSubjects) {
  const search = await fetch(
    `${inbucketUrl}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`
  );
  if (!search.ok) return null;
  const results = (await search.json()) as {
    messages?: { ID: string; Subject: string; To: { Address: string }[] }[];
  };
  const found = results.messages?.find(
    message =>
      authEmailSubjects[type].test(message.Subject) &&
      message.To.some(recipient => recipient.Address === email)
  );
  if (!found) return null;
  const response = await fetch(`${inbucketUrl}/api/v1/message/${found.ID}`);
  if (!response.ok) return null;
  const message = (await response.json()) as { HTML?: string };
  for (const match of message.HTML?.matchAll(/href="(https?:\/\/[^"\s]+)"/g) ?? []) {
    const url = new URL(match[1].replaceAll('&amp;', '&'));
    if (
      url.protocol === 'http:' &&
      ['localhost', '127.0.0.1'].includes(url.hostname) &&
      url.port === '54321' &&
      url.pathname === '/auth/v1/verify' &&
      url.searchParams.get('type') === type
    ) {
      return url.href;
    }
  }
  return null;
}

test('changes the sign-in email after confirming both local mailboxes @nightly @mobile', async ({
  e2eUser,
  isMobile,
  page,
}) => {
  test.setTimeout(240_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const activate = async (control: Locator) => {
    await expect(control).toBeEnabled({ timeout: 30_000 });
    if (isMobile) {
      await control.evaluate(element => element.scrollIntoView({ block: 'center' }));
      await control.tap({ timeout: 20_000 });
    } else {
      await control.press('Enter');
    }
  };
  const sql = db();
  const accountEmail = async () => {
    const [row] = await sql`select email, nullif(email_change, '') as pending,
      email_change_confirm_status as confirmations
      from auth.users where id=${e2eUser.id}`;
    return row;
  };
  const settings = `/user/${e2eUser.id}/settings?tab=passwords`;
  const replacement = `changed-${e2eUser.id}@example.test`;
  const current = page.getByRole('textbox', { name: 'Current Email', exact: true });
  const updated = page.getByRole('textbox', { name: /^New Email(?: \*)?$/ });
  const save = page.getByRole('button', { name: 'Update Email', exact: true });
  const dialog = page.getByRole('dialog', { name: 'Confirm Change' });
  const password = dialog.getByLabel('Current Account Password', { exact: true });
  const confirm = dialog.getByRole('button', { name: 'Confirm', exact: true });

  await page.goto(settings, { waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  await expect(current).toHaveValue(e2eUser.email, { timeout: 30_000 });
  await expect(current).toBeDisabled();
  await updated.fill('incomplete-address', { timeout: 15_000 });
  await expect(updated).toHaveAttribute('aria-invalid', 'true');
  await expect(save).toBeDisabled();
  await updated.fill(e2eUser.email.toUpperCase());
  await expect.soft(save).toBeDisabled({ timeout: 2000 });
  await updated.fill(replacement);
  await activate(save);
  await expect(confirm).toBeDisabled();
  await activate(dialog.getByRole('button', { name: 'Cancel' }));
  await expect(dialog).toHaveCount(0);
  await expect(updated).toHaveValue(replacement);
  await expect(accountEmail()).resolves.toMatchObject({ email: e2eUser.email, pending: null });

  await activate(save);
  await password.fill(`${e2eUser.password}-mistyped`);
  await activate(confirm);
  await expect(dialog.getByText('Current password is incorrect')).toBeVisible();
  await expect
    .soft(dialog.getByRole('alert'))
    .toHaveText('Current password is incorrect', { timeout: 2000 });
  await expect(accountEmail()).resolves.toMatchObject({ email: e2eUser.email, pending: null });
  await password.fill(e2eUser.password);
  await expect(dialog.getByText('Current password is incorrect')).toHaveCount(0);
  await activate(confirm);
  const confirmationNotice = page.locator('[data-sonner-toast]').getByText(/confirmation email/i);
  await expect(confirmationNotice).toBeVisible({ timeout: 30_000 });
  await expect
    .soft(confirmationNotice)
    .toContainText('current and new addresses', { timeout: 2000 });
  await expect(dialog).toHaveCount(0);
  await expect(current).toHaveValue(e2eUser.email);
  await expect.poll(accountEmail).toMatchObject({ email: e2eUser.email, pending: replacement });
  const pendingNotice = page.getByRole('status').filter({ hasText: replacement });
  await expect(pendingNotice).toContainText('awaiting confirmation', { timeout: 30_000 });

  const recipients = isMobile ? [replacement, e2eUser.email] : [e2eUser.email, replacement];
  const links: string[] = [];
  for (const recipient of recipients) {
    let link: string | null = null;
    await expect
      .poll(
        async () => {
          link = await localAuthEmailLink(recipient, 'email_change');
          return !!link;
        },
        { timeout: 30_000 }
      )
      .toBe(true);
    if (!link) throw new Error('The local email-change confirmation link is missing.');
    links.push(link);
  }
  expect(new Set(links).size).toBe(2);

  await page.goto(links[0], { waitUntil: 'domcontentloaded' });
  await expect.poll(accountEmail, { timeout: 30_000 }).toMatchObject({
    email: e2eUser.email,
    pending: replacement,
    confirmations: 1,
  });
  await page.goto(settings, { waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  await expect(current).toHaveValue(e2eUser.email, { timeout: 30_000 });
  await expect(pendingNotice).toContainText('awaiting confirmation');
  await page.goto(links[1], { waitUntil: 'domcontentloaded' });
  await expect
    .poll(accountEmail, { timeout: 30_000 })
    .toMatchObject({ email: replacement, pending: null });
  await page.goto(settings, { waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  await expect(current).toHaveValue(replacement, { timeout: 30_000 });
  await expect(pendingNotice).toHaveCount(0);

  await signOutThroughUserMenu(page);
  const signIn = page.locator('form[data-action-id="auth.sign-in.submit.password"]');
  await expect(signIn).toBeVisible();
  await signIn.locator('#email').fill(e2eUser.email);
  await signIn.locator('#password').fill(e2eUser.password);
  await activate(signIn.getByRole('button', { name: 'Sign in', exact: true }));
  await expect(signIn.getByText('Invalid email or password', { exact: true })).toBeVisible();
  await signInThroughUi(page, { ...e2eUser, email: replacement });
  await page.goto(settings, { waitUntil: 'domcontentloaded' });
  await expect(current).toHaveValue(replacement, { timeout: 30_000 });
});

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

for (const requiresEmailCode of [false, true]) {
  test(`globally revokes sessions when the password changes from a ${requiresEmailCode ? 'stale' : 'recent'} session @nightly @agent1-promotion @mobile`, async ({
    browser,
    page,
    e2eUser,
    isMobile,
  }) => {
    test.setTimeout(240_000);
    if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
    const newPassword = `${e2eUser.password}-changed`;
    const activate = (button: Locator) => (isMobile ? button.tap() : button.press('Enter'));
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
      await expect.poll(countSessions, { timeout: 25_000 }).toBeGreaterThanOrEqual(2);
      const activeSessions = await countSessions();
      if (requiresEmailCode) {
        await db()`update auth.sessions set created_at = now() - interval '25 hours'
        where user_id = ${e2eUser.id}::uuid`;
      }

      await page.goto(`/user/${e2eUser.id}/settings?tab=passwords`);
      await waitForAppReady(page);
      const save = page
        .locator('form[data-action-id="users.account.password.submit"]')
        .getByRole('button', { name: /update account password/i });
      const dialog = page.getByRole('dialog');
      const confirm = dialog.getByRole('button', { name: 'Confirm', exact: true });
      const currentPassword = dialog.locator('#current-account-password');
      const codeInput = dialog.locator('#account-verification-code');

      await page.locator('#account-password').fill(newPassword);
      await page.locator('#account-password-confirm').fill(`${newPassword}-mistyped`);
      await expect(save).toBeDisabled();
      await page.locator('#account-password-confirm').fill(newPassword);
      await activate(save);
      await expect(currentPassword).toBeFocused();
      await expect(confirm).toBeDisabled();
      await activate(dialog.getByRole('button', { name: 'Cancel', exact: true }));
      await expect(dialog).toBeHidden();
      await expect(save).toBeFocused();

      await activate(save);
      await currentPassword.fill(`${e2eUser.password}-mistyped`);
      await activate(confirm);
      await expect(dialog.getByRole('alert')).toHaveText('Current password is incorrect');
      await expect(currentPassword).toHaveAttribute('aria-invalid', 'true');
      await expect.poll(countSessions).toBe(activeSessions);
      await currentPassword.fill(e2eUser.password);
      await activate(confirm);

      if (requiresEmailCode) {
        await expect(codeInput).toBeVisible({ timeout: 25_000 });
        await expect(codeInput).toBeFocused();
        await expect(confirm).toBeDisabled();
        await expect.poll(countSessions).toBe(activeSessions);

        const challenge: { code: string | null } = { code: null };
        await expect
          .poll(
            async () => {
              challenge.code = await latestSecurityCode(e2eUser.email);
              return challenge.code;
            },
            { timeout: 30_000 }
          )
          .not.toBeNull();
        const { code } = challenge;
        if (!code) throw new Error('Security verification code was not delivered.');
        await codeInput.fill('12345');
        await expect(confirm).toBeDisabled();
        await codeInput.fill(code === '000000' ? '000001' : '000000');
        await activate(confirm);
        await expect(dialog.getByRole('alert')).toContainText(
          'The code is incorrect or has expired',
          {
            timeout: 25_000,
          }
        );
        await expect(codeInput).toHaveAttribute('aria-invalid', 'true');
        await expect.poll(countSessions).toBe(activeSessions);
        await codeInput.fill(`${code.slice(0, 3)} ${code.slice(3)}`);
        await expect(codeInput).toHaveValue(code);
        await expect(dialog.getByRole('alert')).toHaveCount(0);
        await activate(confirm);
      }

      await expect(page).toHaveURL(/\/auth\/sign-in/, { timeout: 30_000 });
      await expect.poll(countSessions, { timeout: 25_000 }).toBe(0);
      if (!requiresEmailCode) expect(await latestSecurityCode(e2eUser.email)).toBeNull();
      await secondaryPage.reload({ waitUntil: 'domcontentloaded' });
      await expect(secondaryPage).toHaveURL(/\/auth\/sign-in/, { timeout: 30_000 });

      const signInForm = page.locator('form[data-action-id="auth.sign-in.submit.password"]');
      await signInForm.locator('#email').fill(e2eUser.email);
      await signInForm.locator('#password').fill(e2eUser.password);
      await activate(signInForm.getByRole('button', { name: 'Sign in', exact: true }));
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
}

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
          link = await localAuthEmailLink(e2eUser.email, 'recovery');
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
