import { db } from './fixtures/db';
import { test, expect } from './fixtures/test';
import { gotoReady } from './fixtures/domains/groups';

const baseline = process.env.POLITY_UI_SHOTS === 'before';
for (const theme of baseline ? ['before'] : ['glass', 'white', 'earth']) {
  test(
    'component and route comparison ' + theme + ' @mobile',
    async ({ page, e2eUser, seed }, testInfo) => {
      test.skip(!process.env.POLITY_UI_SHOTS);
      test.setTimeout(900000);
      const profile = '/user/' + e2eUser.id + '/settings?tab=preferences';
      const shots = async (name: string) => {
        for (const width of [390, 1440]) {
          await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
          await page.evaluate(async () => {
            await document.fonts.ready;
            await new Promise(resolve =>
              requestAnimationFrame(() => requestAnimationFrame(resolve))
            );
          });
          await page.screenshot({
            path: testInfo.outputPath(name + '-' + width + '.png'),
            animations: 'disabled',
            caret: 'hide',
          });
        }
      };

      await gotoReady(page, profile);
      if (!baseline) {
        const slug = theme === 'earth' ? 'polity' : theme;
        await page.locator('[data-theme-option="' + slug + '"]').click();
        await expect(page.locator('html')).toHaveAttribute('data-appearance-theme', slug);
        // A hard reload is meaningful after the optimistic selection is durable.
        await expect
          .poll(
            async () => {
              const [row] =
                await db()`select t.slug from public.user_preference p left join public.appearance_theme t on p.appearance_theme_id=t.id where p.user_id=${e2eUser.id}::uuid`;
              return row?.slug ?? 'polity';
            },
            { timeout: 30000 }
          )
          .toBe(slug);
      }
      for (const mode of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: mode, reducedMotion: 'reduce' });
        const prefix = theme + '-' + mode + '-';
        for (const [name, path] of [
          ['profile', profile],
          ['search', '/search?view=list'],
          ['group', '/group/' + seed.groupId],
          ['create', '/create/todo'],
          ['notifications', '/notifications'],
          ['home', '/home'],
        ]) {
          await gotoReady(page, path);
          if (!baseline) {
            await expect(page.locator('html')).toHaveAttribute(
              'data-app-design',
              theme === 'earth' ? 'polity' : theme
            );
            await expect(page.locator('html')).toHaveClass(new RegExp(mode));
            if (name === 'profile')
              await expect(page.locator('[data-theme-option=glass]')).toBeVisible();
            if (name === 'search')
              await expect(
                page.locator(
                  '[data-search-masonry] [data-index="0"][data-search-document-id] .polity-result:not(:has([data-search-card-loading]))'
                )
              ).toBeVisible();
          }
          if (!baseline && name === 'create')
            await expect(page.locator('[data-create-layout-root]')).toBeVisible();
          if (!baseline && name === 'group')
            await expect(page.locator('[data-ui-wiki-title]')).toBeVisible();
          await shots(prefix + name);
        }
        const trigger = page.locator('[data-action-id="navigation.user-menu.open"]:visible');
        await trigger.click();
        await expect(
          page
            .getByRole('dialog')
            .filter({ has: page.locator('[data-action-id^="navigation.user-menu."]') })
        ).toBeVisible();
        await shots(prefix + 'menu');
        await page.keyboard.press('Escape');
        if (!baseline) {
          await gotoReady(page, '/group/' + seed.groupId + '/editor');
          await page
            .locator('[data-action-id="documents.create.open.empty-header"]')
            .getByRole('button', { name: 'New Document' })
            .click();
          const dialog = page.getByRole('dialog', { name: 'Create New Document' });
          const input = dialog.getByRole('textbox', { name: 'Document Title' });
          await expect(input).toBeFocused();
          await input.fill('Council briefing');
          await page.setViewportSize({ width: 390, height: 600 });
          await expect
            .poll(async () => {
              const b = await dialog.boundingBox();
              return b ? Math.round(b.y + b.height) : 0;
            })
            .toBe(600);
          await shots(prefix + 'sheet');
          await expect(input).toHaveValue('Council briefing');
          await expect(input).toBeFocused();
          await page.keyboard.press('Escape');
          await expect(dialog).toBeHidden();
        }
      }
    }
  );
}

test('measures search masonry across the four column widths @nightly', async ({ page, seed }) => {
  test.setTimeout(180000);
  expect(seed.groupId).toBeTruthy();
  await gotoReady(page, '/search?view=list');
  const grid = page.locator('[data-search-masonry]');
  const first = grid.locator('[data-index="0"][data-search-document-id]');
  await expect(first).toBeVisible({ timeout: 30000 });
  const firstId = await first.getAttribute('data-search-document-id');
  for (const [width, lanes] of [
    [390, 1],
    [880, 2],
    [1280, 3],
    [1760, 4],
    [390, 1],
  ]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(grid).toHaveAttribute('data-search-masonry', String(lanes));
    await expect(first).toHaveAttribute('data-search-document-id', firstId!);
    await expect
      .poll(
        () =>
          grid.evaluate(el => {
            const cards = Array.from(el.querySelectorAll<HTMLElement>('[data-search-document-id]'));
            const rects = cards.map(card => card.getBoundingClientRect());
            return {
              lanes: new Set(rects.map(r => Math.round(r.left))).size,
              overlap: rects.some((r, i) =>
                rects
                  .slice(i + 1)
                  .some(
                    b =>
                      r.left < b.right - 1 &&
                      b.left < r.right - 1 &&
                      r.top < b.bottom - 1 &&
                      b.top < r.bottom - 1
                  )
              ),
              variedHeights: new Set(rects.map(r => Math.round(r.height))).size > 1,
            };
          }),
        { timeout: 15000 }
      )
      .toEqual({ lanes, overlap: false, variedHeights: true });
  }
});
