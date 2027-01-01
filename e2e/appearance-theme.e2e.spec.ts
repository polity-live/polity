import { db } from './fixtures/db';
import { gotoReady } from './fixtures/domains/groups';
import { waitForAppReady } from './fixtures/readiness';
import { expect, test } from './fixtures/test';

test.describe('appearance themes', () => {
  test('applies and persists a builtin theme without reloading the app @mobile', async ({
    isMobile,
    page,
    e2eUser,
  }) => {
    if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
    const polityTheme = page.getByRole('button', { name: /^Polity\b/i });
    const spdTheme = page.getByRole('button', { name: /^SPD\b/i });
    const readPersistedTheme = async () => {
      const [row] = await db()`
        select theme.slug from public.user_preference as preference
        left join public.appearance_theme as theme on theme.id = preference.appearance_theme_id
        where preference.user_id = ${e2eUser.id}::uuid
      `;
      return row?.slug;
    };
    const readAppliedTheme = () =>
      page.evaluate(() => {
        const style = getComputedStyle(document.documentElement);
        return {
          background: style.getPropertyValue('--background').trim(),
          card: style.getPropertyValue('--card').trim(),
          primary: style.getPropertyValue('--primary').trim(),
          fontSans: style.getPropertyValue('--font-sans-family').trim(),
        };
      });
    const expectedTheme = {
      background: '#FFF5F5',
      card: '#FFFFFF',
      primary: '#B8183B',
      fontSans: "'Open Sans', ui-sans-serif, system-ui, sans-serif",
    };

    await gotoReady(page, `/user/${e2eUser.id}/settings?tab=preferences`);
    await spdTheme.click();
    await expect(spdTheme).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(readAppliedTheme).toEqual(expectedTheme);
    await expect.poll(readPersistedTheme).toBe('spd');

    await page.reload();
    await waitForAppReady(page);
    await expect(spdTheme).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(readAppliedTheme).toEqual(expectedTheme);

    await polityTheme.click();
    await expect(polityTheme).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(readPersistedTheme).toBeNull();
    await page.reload();
    await waitForAppReady(page);
    await expect(polityTheme).toHaveAttribute('aria-pressed', 'true');
  });
});
