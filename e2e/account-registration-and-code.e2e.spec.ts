import { signInThroughUi } from './fixtures/auth-flow-page';
import { localAuthEmailLink, localSignInCode } from './fixtures/auth-mail';
import { db } from './fixtures/db';
import { waitForAppReady } from './fixtures/readiness';
import { expect, test } from './fixtures/test';

test.use({ storageState: { cookies: [], origins: [] } });

test('registers a new account and signs in after confirming the delivered email @pr @mobile', async ({
  e2eRun,
  page,
}) => {
  test.setTimeout(150_000);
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
    await expect(page.getByText(account.email, { exact: false })).toBeVisible();
    await expect.poll(accountRow).toMatchObject({ confirmed: false });

    await page.goto('/home');
    await expect(page).toHaveURL(/\/auth\/sign-in/);

    let confirmationLink: string | null = null;
    await expect
      .poll(async () => {
        confirmationLink = await localAuthEmailLink(account.email, 'signup');
        return Boolean(confirmationLink);
      })
      .toBe(true);
    if (!confirmationLink) throw new Error('The local signup confirmation link was not delivered.');
    await page.goto(confirmationLink);
    await expect.poll(accountRow).toMatchObject({ confirmed: true });

    // A clean browser must now be able to authenticate using the original password.
    await page.context().clearCookies();
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });
    await page.goto('/auth/sign-in');
    await signInThroughUi(page, account, /^\/(?:home|onboarding)(?:\/|$)/);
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
  await expect(page).toHaveURL(/\/auth\/verify/);
  const digits = page.locator('fieldset input[inputmode="numeric"]');
  await expect(digits).toHaveCount(6);

  let code: string | null = null;
  await expect
    .poll(async () => {
      code = await localSignInCode(e2eUser.email);
      return Boolean(code);
    })
    .toBe(true);
  if (!code) throw new Error('The local one-time sign-in code was not delivered.');
  const receivedCode: string = code;

  async function enterCode(value: string) {
    for (const [index, digit] of Array.from(value).entries()) {
      await digits.nth(index).fill(digit);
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
  await expect(page).toHaveURL(/\/home(?:[/?]|$)/);
  await waitForAppReady(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL(/\/home(?:[/?]|$)/);
  await waitForAppReady(page);
});
