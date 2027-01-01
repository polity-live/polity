import { ALPHA_WARNING_SESSION_KEY } from '@/features/shared/constants';

import { finishOnboardingWithoutSelections } from './fixtures/auth-flow-page';
import { localAuthEmailLink, localSignInCode } from './fixtures/auth-mail';
import { db, e2eBaseUrl } from './fixtures/db';
import { waitForAppReady } from './fixtures/readiness';
import { expect, test } from './fixtures/test';

test.use({ storageState: { cookies: [], origins: [] } });

test('registers a new account and signs in after confirming the delivered email @pr @mobile', async ({
  browser,
  e2eRun,
  isMobile,
  page,
}) => {
  test.setTimeout(180_000);
  const account = e2eRun.actor('self-signup');
  const accountRow = async () => {
    const [row] = await db()<{ id: string; confirmed: boolean }[]>`
      select id, email_confirmed_at is not null as confirmed
      from auth.users
      where email = ${account.email}
    `;
    return row;
  };

  expect(await accountRow()).toBeUndefined();
  try {
    await page.goto('/auth/sign-in');
    await expect(page.getByTestId('app-hydration')).toHaveAttribute('data-state', 'hydrated');
    await page.locator('[data-action-id="auth.sign-in.navigate.sign-up"]').click();
    const form = page.locator('form[data-action-id="auth.sign-up.submit.password"]');
    await form.getByRole('textbox', { name: /email/i }).fill(account.email);
    await form.locator('#password').fill(account.password);
    await form.locator('#confirm-password').fill(account.password);
    await form.getByRole('button', { name: /create account/i }).click();
    await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible({
      timeout: 45_000,
    });
    await expect(page.getByText(account.email, { exact: false })).toBeVisible();
    await expect.poll(accountRow).toMatchObject({ confirmed: false });

    await page.goto('/home');
    await expect(page).toHaveURL(/\/auth\/sign-in/);

    let confirmationLink: string | null = null;
    await expect
      .poll(
        async () => {
          confirmationLink = await localAuthEmailLink(account.email, 'signup');
          return Boolean(confirmationLink);
        },
        { timeout: 45_000 }
      )
      .toBe(true);
    if (!confirmationLink) throw new Error('The local signup confirmation link was not delivered.');
    await page.goto(confirmationLink);
    await expect.poll(accountRow).toMatchObject({ confirmed: true });

    const newSession = await browser.newContext({
      baseURL: e2eBaseUrl(),
      viewport: page.viewportSize() ?? undefined,
      isMobile,
      hasTouch: isMobile,
    });
    try {
      await newSession.addInitScript(
        key => sessionStorage.setItem(key, 'true'),
        ALPHA_WARNING_SESSION_KEY
      );
      const signInPage = await newSession.newPage();
      await signInPage.goto('/auth/sign-in');
      const signIn = signInPage.locator('form[data-action-id="auth.sign-in.submit.password"]');
      await expect(signInPage.getByTestId('app-hydration')).toHaveAttribute(
        'data-state',
        'hydrated'
      );
      await signIn.locator('#email').fill(account.email);
      await signIn.locator('#password').fill(account.password);
      await signIn.getByRole('button', { name: 'Sign in', exact: true }).click();
      await expect(signInPage.locator('#firstName')).toBeVisible({ timeout: 45_000 });
      await signInPage.locator('#firstName').fill('Casey');
      await signInPage.locator('#lastName').fill('River');
      await signInPage
        .locator('#onboarding-name-form')
        .evaluate(form => (form as HTMLFormElement).requestSubmit());
      await finishOnboardingWithoutSelections(signInPage);
      await expect(signInPage.getByRole('heading', { name: "You're all set!" })).toBeVisible();
      const created = await accountRow();
      if (!created) throw new Error('The confirmed account could not be found.');
      const [profile] = await db()`
        select first_name, last_name from public."user" where id = ${created.id}::uuid
      `;
      expect(profile).toEqual({ first_name: 'Casey', last_name: 'River' });
    } finally {
      await newSession.close();
    }
  } finally {
    const created = await accountRow();
    if (created) e2eRun.registerActorId(created.id);
  }
});

test('rejects an incorrect code and signs in with the code delivered by email @pr @mobile', async ({
  e2eUser,
  page,
}) => {
  test.setTimeout(150_000);
  await page.goto('/auth/sign-in');
  await expect(page.getByTestId('app-hydration')).toHaveAttribute('data-state', 'hydrated');
  await page.locator('#email').fill(e2eUser.email);
  await page.locator('[data-action-id="auth.sign-in.authenticate.magic-link"]').click();
  await expect(page).toHaveURL(/\/auth\/verify/, { timeout: 45_000 });
  const digits = page.locator('fieldset input[inputmode="numeric"]');
  await expect(digits).toHaveCount(6);

  let code: string | null = null;
  await expect
    .poll(
      async () => {
        code = await localSignInCode(e2eUser.email);
        return Boolean(code);
      },
      { timeout: 45_000 }
    )
    .toBe(true);
  if (!code) throw new Error('The local one-time sign-in code was not delivered.');
  const receivedCode: string = code;

  async function enterCode(value: string) {
    for (const [index, digit] of Array.from(value).entries()) {
      await page.getByRole('textbox', { name: `Digit ${index + 1}`, exact: true }).fill(digit);
    }
  }

  const incorrectCode = String((Number(receivedCode[0]) + 1) % 10) + receivedCode.slice(1);
  await enterCode(incorrectCode);
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page).toHaveURL(/\/auth\/verify/);
  for (const input of await digits.all()) {
    await input.clear();
  }

  await enterCode(receivedCode);
  await expect(page).toHaveURL(/\/home(?:[/?]|$)/, { timeout: 45_000 });
  await waitForAppReady(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL(/\/home(?:[/?]|$)/);
  await waitForAppReady(page);
});
