import { expect, test } from '@playwright/test';
import { ALPHA_WARNING_SESSION_KEY } from '@/features/shared/constants';

const searchLabel = /Search documentation|Dokumentation durchsuchen/;
const openNavigationLabel = /Open docs navigation|Docs-Navigation öffnen/;

test.describe('public documentation', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(key => sessionStorage.setItem(key, 'true'), ALPHA_WARNING_SESSION_KEY);
  });
  test('searches sections by keyboard and opens their anchors @nightly', async ({ page }) => {
    await page.goto('/docs');

    await expect(page.getByText('Polity Docs')).toBeVisible();
    await page.keyboard.press('/');

    const search = page.getByRole('combobox', { name: searchLabel });
    await expect(search).toBeFocused();
    await search.fill('ballot');

    const result = page
      .getByRole('option', { name: /Votes|Abstimmungen/, selected: true })
      .filter({ visible: true });
    await expect(result).toHaveCount(1);
    await page.keyboard.press('Enter');

    await expect(page).toHaveURL(/\/docs\/guides\/votes#[a-z-]+$/);
    const sectionId = new URL(page.url()).hash.slice(1);
    await expect(page.locator(`section#${sectionId}`)).toBeVisible();
  });

  test('returns focus to the search opener on dismissal @nightly @mobile', async ({ page }) => {
    await page.goto('/docs/guides/groups');

    const trigger = page.locator('[data-action-id="docs.shell.search.open"]');
    const search = page.getByRole('combobox', { name: searchLabel });
    await trigger.press('Enter');
    await expect(search).toBeFocused();
    await search.press('Escape');
    await expect(search).toBeHidden();
    await expect(trigger).toBeFocused();

    await trigger.click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /^(Close|Schließen)$/ })
      .click();
    await expect(search).toBeHidden();
    await expect(trigger).toBeFocused();

    const home = page.locator('[data-action-id="docs.shell.home.open"]').filter({ visible: true });
    await home.focus();
    await home.press('/');
    await expect(search).toBeFocused();
    await search.press('Escape');
    await expect(search).toBeHidden();
    await expect(home).toBeFocused();
  });

  test('renders the article navigation and redirects legacy links @nightly @mobile', async ({
    page,
    isMobile,
  }) => {
    await page.goto('/docs/groups');

    await expect(page).toHaveURL(/\/docs\/guides\/groups$/);
    await expect(page.getByRole('heading', { level: 1, name: /Groups|Gruppen/ })).toBeVisible();
    if (isMobile) {
      await page.getByText(/Show page overview|Seitenübersicht anzeigen/).click();
    }

    const contents = page.getByRole('navigation', { name: /On this page|Auf dieser Seite/ });
    await expect(contents).toBeVisible();
    await contents.getByRole('link', { name: /Typical workflow|Typischer Ablauf/ }).click();
    await expect(page).toHaveURL(/\/docs\/guides\/groups#workflow$/);
    await expect(page.locator('section#workflow')).toBeInViewport();
  });

  test('uses a drawer and collapsible page overview on mobile @nightly @mobile', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/docs/guides/groups');

    await expect(page.getByRole('button', { name: openNavigationLabel })).toBeVisible();
    await expect(page.getByText(/Show page overview|Seitenübersicht anzeigen/)).toBeVisible();

    await page.getByRole('button', { name: openNavigationLabel }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(
      page.getByRole('navigation', { name: /Documentation|Dokumentation/ })
    ).toBeVisible();
  });
});
