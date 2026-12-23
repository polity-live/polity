import { db } from './fixtures/db';
import { gotoReady } from './fixtures/domains/groups';
import { waitForAppReady } from './fixtures/readiness';
import { test, expect } from './fixtures/test';

test.describe('currency localization', () => {
  test('persists the display currency and uses it as payment default @mobile', async ({
    isMobile,
    page,
    e2eUser,
  }) => {
    if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
    const currencySelector = page.getByRole('combobox', {
      name: /display currency|anzeigewährung/i,
    });

    await gotoReady(page, `/user/${e2eUser.id}/settings?tab=preferences`);
    await currencySelector.click();
    await page
      .getByRole('listbox')
      .getByRole('option', { name: /\(USD\)$/ })
      .click();
    await expect(currencySelector).toContainText('USD');
    await expect
      .poll(async () => {
        const [row] = await db()`
        select display_currency from public.user_preference where user_id = ${e2eUser.id}::uuid
      `;
        return row?.display_currency;
      })
      .toBe('USD');

    await page.reload();
    await waitForAppReady(page);
    await expect(currencySelector).toContainText('USD');

    await gotoReady(page, '/create/payment');
    await expect(page.getByRole('combobox', { name: /^(currency|währung)$/i })).toContainText(
      'USD'
    );
  });
});
