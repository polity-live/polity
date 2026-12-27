import type { BrowserContext, Locator } from '@playwright/test';

import { ALPHA_WARNING_SESSION_KEY } from '@/features/shared/constants';

import { expect, test } from './fixtures/test';
import {
  finishOnboardingWithoutSelections,
  signInThroughUi,
  signOutThroughUserMenu,
} from './fixtures/auth-flow-page';
import { db, e2eBaseUrl, e2eDatabaseUrl } from './fixtures/db';
import { waitForAppReady } from './fixtures/readiness';
import { isLocalTestDatabase } from '../src/test/local-database';

const inbucketUrl = process.env.INBUCKET_URL ?? 'http://127.0.0.1:54324';

test('returns to AI settings after canceling a ChatGPT account connection @nightly @mobile', async ({
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(150_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 720 });
  const settings = `/user/${seed.userId}/settings`;
  const connection = page.locator('[data-action-id="users.ai.chatgpt.link"]');
  const callback = '/auth/callback?chatgpt=link&error=access_denied';

  await page.goto(`${settings}?tab=ai`, { waitUntil: 'domcontentloaded' });
  await expect(connection).toBeVisible({ timeout: 45_000 });

  if (process.env.VITE_CHATGPT_LOGIN_ENABLED === 'true') {
    await page.route('**/auth/v1/user/identities/authorize?*', async route => {
      const request = new URL(route.request().url());
      expect(request.searchParams.get('provider')).toBe('custom:openai');
      const redirect = new URL(request.searchParams.get('redirect_to') ?? '');
      expect(redirect.href).toBe(new URL('/auth/callback?chatgpt=link', page.url()).href);
      await route.fulfill({ json: { url: new URL(callback, redirect).href } });
    });
    await expect(connection).toBeEnabled();
    if (isMobile) await connection.tap();
    else await connection.press('Enter');
  } else {
    // The normal test build disables the provider button. Exercise the same callback directly.
    await page.evaluate(userId => {
      sessionStorage.setItem('polity_chatgpt_link_user', userId);
    }, seed.userId);
    await page.goto(callback, { waitUntil: 'domcontentloaded' });
  }
  await expect(
    page.getByText('The external sign-in or account connection could not be completed')
  ).toBeVisible({ timeout: 30_000 });
  await expect(page).toHaveURL(
    url => url.pathname === settings && url.searchParams.get('tab') === 'ai',
    { timeout: 12_000 }
  );
  await expect(connection).toBeVisible();
  await expect(
    page.getByText('Polity sign-in: ChatGPT not linked.', { exact: true })
  ).toBeVisible();
  if (process.env.VITE_CHATGPT_LOGIN_ENABLED === 'true') await expect(connection).toBeEnabled();
  expect(await page.evaluate(() => sessionStorage.getItem('polity_chatgpt_link_user'))).toBeNull();
});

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
  signup: /confirm your email address for polity|bestätige deine e-mail-adresse für polity/i,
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

test.describe('Password registration', () => {
  test.use({ locale: 'en-US', storageState: { cookies: [], origins: [] } });

  test('registers an account, confirms its email and completes onboarding @nightly @mobile', async ({
    context,
    e2eRun,
    isMobile,
    page,
  }) => {
    test.setTimeout(300_000);
    for (const address of [e2eBaseUrl(), inbucketUrl]) {
      expect(['localhost', '127.0.0.1']).toContain(new URL(address).hostname);
    }
    expect(isLocalTestDatabase(e2eDatabaseUrl())).toBe(true);

    const narrowViewport = { width: 320, height: 740 };
    if (isMobile) await page.setViewportSize(narrowViewport);
    const activate = (item: Locator) => (isMobile ? item.tap() : item.press('Enter'));
    const account = e2eRun.actor('unregistered-password-account');
    const sql = db();
    const registration = async () => {
      const [row] = await sql<{ id: string; confirmed: boolean }[]>`
        select id, email_confirmed_at is not null as confirmed from auth.users
        where email = ${account.email}
      `;
      return row;
    };
    expect(await registration()).toBeUndefined();

    try {
      await page.goto('/auth/sign-up');
      await expect(page.getByTestId('app-hydration')).toHaveAttribute('data-state', 'hydrated', {
        timeout: 45_000,
      });
      const signup = page.locator('form[data-action-id="auth.sign-up.submit.password"]');
      const email = signup.locator('#email');
      const password = signup.locator('#password');
      const confirm = signup.locator('#confirm-password');
      const create = signup.getByRole('button', { name: 'Create account', exact: true });
      await expect(create).toBeDisabled();
      await email.fill('incorrect-address');
      await expect(email).toHaveAttribute('aria-invalid', 'true');
      await expect(create).toBeDisabled();
      await email.fill(account.email);
      await password.fill('short');
      await confirm.fill('other');
      await expect(confirm).toHaveAttribute('aria-invalid', 'true');
      await confirm.fill('short');
      await expect(confirm).not.toHaveAttribute('aria-invalid', 'true');
      await expect.soft(confirm).not.toHaveAttribute('data-valid', 'true', { timeout: 1500 });
      await expect(create).toBeDisabled();
      expect(await registration()).toBeUndefined();

      await password.fill(account.password);
      await confirm.fill(account.password);
      await expect(create).toBeEnabled();
      await activate(create);
      const pending = page.getByRole('heading', { name: 'Check your email', exact: true });
      await expect(pending).toBeVisible({ timeout: 35_000 });
      await expect.soft(pending).toBeFocused({ timeout: 1500 });
      await expect(pending).toHaveAccessibleDescription(
        `We sent a confirmation link to ${account.email}.`
      );
      await expect(
        page.getByText(`We sent a confirmation link to ${account.email}.`)
      ).toBeVisible();
      await expect.poll(registration).toMatchObject({ confirmed: false });

      await activate(page.getByRole('button', { name: 'Use a different email', exact: true }));
      await expect(email).toBeVisible();
      await expect.soft(email).toBeFocused({ timeout: 1500 });
      await expect(password).toHaveValue('');
      await expect(confirm).toHaveValue('');

      let confirmationLink: string | null = null;
      await expect
        .poll(
          async () => {
            confirmationLink = await localAuthEmailLink(account.email, 'signup');
            return !!confirmationLink;
          },
          { timeout: 35_000 }
        )
        .toBe(true);
      if (!confirmationLink) throw new Error('The local signup confirmation link is missing.');

      await page.goto('/auth/sign-in');
      const signIn = page.locator('form[data-action-id="auth.sign-in.submit.password"]');
      await expect(page.getByTestId('app-hydration')).toHaveAttribute('data-state', 'hydrated', {
        timeout: 45_000,
      });
      await signIn.locator('#email').fill(account.email);
      await signIn.locator('#password').fill(account.password);
      const signInButton = signIn.locator('button[data-action-id="auth.sign-in.submit.password"]');
      await expect(signInButton).toBeEnabled();
      await activate(signInButton);
      await expect(signIn.getByText('Invalid email or password', { exact: true })).toBeVisible({
        timeout: 25_000,
      });
      await expect.soft(signIn.getByRole('alert')).toHaveText('Invalid email or password', {
        timeout: 2000,
      });
      await expect(page).toHaveURL(/\/auth\/sign-in/);
      expect((await registration())?.confirmed).toBe(false);

      const confirmedPage = isMobile ? page : await context.newPage();
      await confirmedPage.addInitScript(
        key => sessionStorage.setItem(key, 'true'),
        ALPHA_WARNING_SESSION_KEY
      );
      await confirmedPage.goto(confirmationLink, { waitUntil: 'domcontentloaded' });
      await expect.poll(registration, { timeout: 35_000 }).toMatchObject({ confirmed: true });
      const firstName = confirmedPage.locator('#firstName');
      await expect(firstName).toBeVisible({ timeout: 60_000 });
      await firstName.fill('Signup');
      await confirmedPage.locator('#lastName').fill('Browser Test');
      await activate(confirmedPage.locator('button[form="onboarding-name-form"]'));
      await finishOnboardingWithoutSelections(confirmedPage);
      await expect(confirmedPage.getByRole('heading', { name: "You're all set!" })).toBeVisible();
      await expect(confirmedPage.getByText('Signup Browser Test', { exact: true })).toBeVisible();

      const user = await registration();
      if (!user) throw new Error('The confirmed smoke-test account is missing.');
      await expect
        .poll(
          async () => {
            const [profile] =
              await sql`select first_name, last_name from public."user" where id = ${user.id}`;
            return profile;
          },
          { timeout: 25_000 }
        )
        .toMatchObject({ first_name: 'Signup', last_name: 'Browser Test' });
      await confirmedPage.goto('/notifications');
      await waitForAppReady(confirmedPage);
      await confirmedPage.reload({ waitUntil: 'domcontentloaded' });
      await waitForAppReady(confirmedPage);
      await expect(confirmedPage).toHaveURL(/\/notifications$/);
      await signOutThroughUserMenu(confirmedPage);
      await confirmedPage.goto('/auth/sign-in?redirect=%2Fnotifications');
      await signInThroughUi(confirmedPage, account, '/notifications');
    } finally {
      const user = await registration();
      if (user) e2eRun.registerActorId(user.id);
    }
  });
});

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
