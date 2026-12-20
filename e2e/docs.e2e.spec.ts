import { expect, test, type Page } from '@playwright/test';
import { ALPHA_WARNING_SESSION_KEY } from '@/features/shared/constants';

const searchLabel = /Search documentation|Dokumentation durchsuchen/;
const openNavigationLabel = /Open docs navigation|Docs-Navigation öffnen/;

async function gotoDocs(page: Page, path: string) {
  const response = await page.goto(path);
  await expect(page.getByTestId('app-hydration')).toBeAttached({ timeout: 45_000 });
  return response;
}

test.describe('public documentation', () => {
  test.use({ locale: 'en-US' });

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(key => sessionStorage.setItem(key, 'true'), ALPHA_WARNING_SESSION_KEY);
  });
  test('searches sections by keyboard and opens their anchors @nightly', async ({ page }) => {
    await gotoDocs(page, '/docs');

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
    await gotoDocs(page, '/docs/guides/groups');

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

  test('keeps the highest ranked search match available in the keyboard dialog @nightly', async ({
    page,
  }) => {
    await gotoDocs(page, '/docs/guides/groups');
    await page.getByRole('button', { name: searchLabel }).click();
    const search = page.getByRole('combobox', { name: searchLabel });
    await search.fill('groups membership');

    await expect(page.getByRole('option', { selected: true })).toHaveText(
      /Common issues and guidance/
    );
    await search.press('Enter');
    await expect(page).toHaveURL(/\/docs\/guides\/groups#troubleshooting$/);
  });

  test('renders the article navigation and redirects legacy links @nightly @mobile', async ({
    page,
    isMobile,
  }) => {
    const response = await gotoDocs(page, '/docs/groups');

    expect(response?.request().redirectedFrom()?.url()).toMatch(/\/docs\/groups$/);
    await expect(page).toHaveURL(/\/docs\/guides\/groups$/);
    await expect(page.getByRole('heading', { level: 1, name: /Groups|Gruppen/ })).toBeVisible({
      timeout: 30_000,
    });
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
    await page.setViewportSize({ width: 320, height: 720 });
    await gotoDocs(page, '/docs/guides/groups');

    const navigation = page.getByRole('button', { name: openNavigationLabel });
    const searchTrigger = page.getByRole('button', { name: searchLabel });
    await expect(navigation).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/Show page overview|Seitenübersicht anzeigen/)).toBeVisible();
    await expect(page.getByRole('main')).toHaveCount(1);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

    await navigation.press('Enter');
    const drawer = page.getByRole('dialog');
    await expect(drawer).toBeVisible();
    await expect(
      page.getByRole('navigation', { name: /Documentation|Dokumentation/ })
    ).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
    await expect(navigation).toBeFocused();

    await searchTrigger.click();
    await page.getByRole('combobox', { name: searchLabel }).fill('long-query'.repeat(20));
    const results = page.locator('[data-action-id="docs.search.results.open-all"]');
    await expect(results).toBeVisible();
    await expect
      .poll(() => results.evaluate(button => button.scrollWidth - button.clientWidth))
      .toBe(0);
  });
});
