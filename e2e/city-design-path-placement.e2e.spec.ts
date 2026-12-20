import type { Locator, Page } from '@playwright/test';
import { createEmptyCityDesignState } from '@/features/amendments/city-design/state/cityDesignReducer';
import { db } from './fixtures/db';
import { governanceEntityId } from './fixtures/domains/governance';
import { gotoReady } from './fixtures/domains/groups';
import { expect, test } from './fixtures/test';

const action = (page: Page, id: string) =>
  page.locator(`[data-action-id="amendments.city-${id}"]:visible`);
const activate = (item: Locator, touch: boolean) =>
  touch ? item.tap({ timeout: 10_000 }) : item.press('Enter', { timeout: 10_000 });

test('cancels a partly drawn path and finishes and saves a distinct planned water area @nightly @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(155_000);
  const designId = governanceEntityId(e2eRun, 'city-qa-path-placement');
  const sql = db();
  await sql`insert into public.amendment_city_design (id,amendment_id,created_by_id,title,design_state)
    values (${designId},${seed.amendmentId},${seed.userId},'QA path placement',${sql.json(createEmptyCityDesignState())})`;
  const route = `/amendment/${seed.amendmentId}/citydesign`;
  await gotoReady(page, route);
  const canvas = page.locator('[data-tutorial-anchor="city-design-map-canvas"] canvas').first();
  const section = action(page, 'topbar.open.placement-section').and(
    page.getByRole('button', { name: /water/i })
  );
  const selectWater = async () => {
    await activate(section, isMobile);
    const tool = action(page, 'topbar.select.placement-tool').filter({
      hasText: /retention|water area/i,
    });
    await expect(tool).toHaveCount(1, { timeout: 8_000 });
    if (isMobile) await tool.tap({ timeout: 10_000 });
    else await tool.click({ timeout: 10_000 });
    await expect(section).toHaveAttribute('aria-expanded', 'false');
  };
  await expect(section).toBeVisible({ timeout: 25_000 });
  const point = async (x: number, y: number) => {
    const bounds = (await canvas.boundingBox())!;
    const position = { x: Math.round(bounds.width * x), y: Math.round(bounds.height * y) };
    if (isMobile) await canvas.tap({ position, timeout: 8_000 });
    else await canvas.click({ position, timeout: 8_000 });
  };
  const finish = action(page, 'canvas.finish.path-placement');
  const cancel = action(page, 'canvas.cancel.path-placement');
  await selectWater();
  await point(0.39, 0.66);
  await expect(cancel).toBeVisible();
  await expect(finish).toBeDisabled();
  await point(0.51, 0.64);
  await expect(finish).toBeEnabled();
  await activate(cancel, isMobile);
  await expect(cancel).toBeHidden();
  const stored = async () =>
    (await sql`select design_state from public.amendment_city_design where id=${designId}`)[0]
      .design_state;
  expect((await stored()).objects).toEqual([]);
  await selectWater();
  await point(0.37, 0.67);
  await point(0.49, 0.6);
  await point(0.61, 0.66);
  await expect(finish).toBeEnabled();
  await activate(finish, isMobile);
  await expect(finish).toBeHidden();
  await activate(action(page, 'topbar.save.design'), isMobile);
  await expect
    .poll(async () => (await stored()).objects, { timeout: 25_000 })
    .toEqual([
      expect.objectContaining({
        type: 'water_area',
        geometry: expect.objectContaining({
          kind: 'path_corridor',
          points: expect.arrayContaining([expect.any(Object)]),
        }),
      }),
    ]);
  await gotoReady(page, route);
  await activate(action(page, 'objects.open.menu'), isMobile);
  await expect(action(page, 'objects.select.object')).toHaveCount(1);
});
