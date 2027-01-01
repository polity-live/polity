import { expect, test } from './fixtures/test';

test.use({ locale: 'en-US', storageState: { cookies: [], origins: [] } });

test('reaches public pricing from the support page without signing in @pr', async ({ page }) => {
  await page.goto('/support');
  await expect(page.getByRole('heading', { name: 'Support Polity', exact: true })).toBeVisible();

  await page.locator('[data-action-id="public-pages.support-area.internal.open"]').click();
  await expect(page).toHaveURL(/\/pricing$/);
  await expect(page.getByRole('heading', { name: 'Pricing', exact: true })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Our Transparent Pricing Philosophy' })
  ).toBeVisible();
});

test('follows the public privacy, terms and imprint links without an account @pr', async ({
  page,
}) => {
  await page.goto('/privacy-policy');
  await expect(
    page.getByRole('heading', { name: 'Privacy Policy', level: 1, exact: true })
  ).toBeVisible();

  await page
    .locator('[data-action-id="public-pages.legal.related.open"][href="/terms-and-conditions"]')
    .click();
  await expect(page).toHaveURL(/\/terms-and-conditions$/);
  await expect(
    page.getByRole('heading', { name: 'Terms & Conditions', level: 1, exact: true })
  ).toBeVisible();

  await page.locator('[data-action-id="public-pages.legal.related.open"][href="/imprint"]').click();
  await expect(page).toHaveURL(/\/#imprint$/);
  await expect(
    page.locator('#imprint').getByRole('heading', { name: 'Imprint', level: 2, exact: true })
  ).toBeVisible();
});
