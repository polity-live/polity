import { readFileSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import { getCityDesignCostSummary } from '@/features/amendments/city-design/logic/cityDesignCosting';
import { createPointCityDesignObject } from '@/features/amendments/city-design/logic/cityDesignPlacement';
import { createEmptyCityDesignState } from '@/features/amendments/city-design/state/cityDesignReducer';
import {
  formatCurrencyMajor,
  minorToMajor,
  type ExchangeRateQuote,
} from '@/features/shared/logic/currency';
import { db } from './fixtures/db';
import { governanceEntityId } from './fixtures/domains/governance';
import { gotoReady } from './fixtures/domains/groups';
import { expect, test } from './fixtures/test';

test.use({ actionTimeout: 12_000 });
const action = (page: Page, id: string) =>
  page.locator(`[data-action-id="amendments.${id}"]:visible`);
const activate = (item: Locator, touch: boolean) => (touch ? item.tap() : item.press('Enter'));

test('collapses the city area picker, clears a location draft and opens the cost conversion source @nightly @mobile', async ({
  context,
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(155_000);
  const sql = db();
  const designId = governanceEntityId(e2eRun, 'city-qa-area-and-cost');
  const plan = createEmptyCityDesignState();
  plan.objects = [
    createPointCityDesignObject({ id: 'qa-cost-area-tree', type: 'tree', point: { x: 0, z: 0 } }),
  ];
  await sql`insert into public.amendment_city_design (id,amendment_id,created_by_id,title,design_state)
    values (${designId},${seed.amendmentId},${seed.userId},'QA area and cost',${sql.json(plan)})`;
  await sql`insert into public.user_preference(user_id,display_currency) values (${seed.userId},'USD')
    on conflict (user_id) do update set display_currency=excluded.display_currency`;
  await context.route('https://*.tile.openstreetmap.org/**', route => route.abort());
  await context.route('https://frankfurter.dev/**', route =>
    route.fulfill({
      contentType: 'text/plain',
      body: 'QA controlled currency-rate source',
    })
  );
  const path = `/amendment/${seed.amendmentId}/citydesign`;
  await gotoReady(page, path);
  const area = action(page, 'city-topbar.open.area-picker');
  await expect(area).toBeVisible({ timeout: 25_000 });
  await activate(area, isMobile);
  const toggle = action(page, 'street-area.toggle.map-section');
  const city = page.locator('#city-design-location-search-city:visible');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const switchMap = async () => {
    if (isMobile) await toggle.tap();
    else await toggle.click();
  };
  await switchMap();
  await expect(area).toHaveAttribute('aria-expanded', 'true');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(city).toBeHidden();
  await switchMap();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(city).toBeVisible({ timeout: 15_000 });
  await city.fill('QA Region Name');
  await expect(city).toHaveValue('QA Region Name');
  await activate(action(page, 'street-area.reset.location-search'), isMobile);
  await expect(city).toHaveValue('');
  const closeArea = page
    .getByRole('dialog', { name: 'Map section', exact: true })
    .getByRole('button', { name: 'Close', exact: true });
  if (isMobile) await closeArea.tap();
  else await closeArea.click();
  await expect(area).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toBeHidden();

  const ratesResponse = page.waitForResponse(
    response => new URL(response.url()).pathname === '/api/currency/rates' && response.ok(),
    { timeout: 35_000 }
  );
  const costSummary = action(page, 'city-topbar.open.cost-summary');
  const visibleCost = (await costSummary.innerText()).trim();
  expect(visibleCost).not.toBe('');
  await expect(costSummary).toHaveAccessibleName(`${visibleCost}, Costs`);
  await activate(costSummary, isMobile);
  const costs = page
    .locator('[data-slot="popover-content"]:visible')
    .filter({ has: page.getByRole('heading', { name: /cost/i }) });
  await expect(costs).toBeVisible();
  const { rates } = (await (await ratesResponse).json()) as { rates: ExchangeRateQuote[] };
  const quote = rates.find(rate => rate.baseCurrency === 'EUR' && rate.quoteCurrency === 'USD');
  expect(quote).toMatchObject({
    source: 'frankfurter',
    rateDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
  });
  expect(quote!.rate).toBeGreaterThan(0);
  test.info().annotations.push({ type: 'exchange-rate-cache', description: quote!.cacheStatus });
  const amount = minorToMajor(getCityDesignCostSummary(plan.objects).totalCostMinor, 'EUR');
  const header = costs.getByRole('heading', { name: /cost/i }).locator('..');
  await expect(
    header.getByText(
      formatCurrencyMajor(amount * quote!.rate, 'USD', 'en', { approximate: true }),
      { exact: true }
    )
  ).toBeVisible();
  await expect(header).toContainText(quote!.rateDate);
  await expect(action(page, 'city-cost.select.comparison-mode')).toHaveCount(0);
  const source = header.getByRole('link', { name: 'Frankfurter', exact: true });
  await expect(source).toHaveAttribute('href', 'https://frankfurter.dev/', { timeout: 25_000 });
  await expect(source.locator('..')).toContainText('€');
  const popup = context.waitForEvent('page');
  await activate(source, isMobile);
  const destination = await popup;
  await expect(destination).toHaveURL('https://frankfurter.dev/');
  await expect(destination.locator('body')).toHaveText('QA controlled currency-rate source');
  await destination.close();
});

test('loads the tutorial map, toggles an object and reopens the saved map @nightly @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(220_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const sql = db();
  const designId = governanceEntityId(e2eRun, 'city-qa-tutorial-map');
  const tutorialId = governanceEntityId(e2eRun, 'city-qa-tutorial-run');
  const fixture = new URL(
    '../src/features/app-tutorial/fixtures/euckenstrasse-38-osm.json',
    import.meta.url
  );
  const { snapshot } = JSON.parse(readFileSync(fixture, 'utf8'));
  const plan = createEmptyCityDesignState();
  const tree = createPointCityDesignObject({
    id: 'qa-map-tree',
    type: 'tree',
    point: { x: 16, z: 8 },
  });
  plan.objects = [tree];
  await sql`insert into public.app_tutorial_run (id,user_id,status,current_checkpoint_id,fixture_version)
    values (${tutorialId},${seed.userId},'paused','city-design-load-osm',1)`;
  await sql`update public.amendment set tutorial_run_id=${tutorialId} where id=${seed.amendmentId}`;
  await sql`insert into public.amendment_city_design (id,amendment_id,created_by_id,title,design_state)
    values (${designId},${seed.amendmentId},${seed.userId},'QA tutorial map',${sql.json(plan)})`;
  const saved = async () =>
    (await sql`select design_state from public.amendment_city_design where id=${designId}`)[0]
      ?.design_state;
  const route = `/amendment/${seed.amendmentId}/citydesign`;
  await gotoReady(page, route);
  const load = action(page, 'city-topbar.load.osm');
  const save = action(page, 'city-topbar.save.design');
  await expect(load).toBeVisible({ timeout: 25_000 });
  if (isMobile) await load.tap({ timeout: 50_000 });
  else await load.press('Enter', { timeout: 50_000 });
  await expect(save).toBeEnabled({ timeout: 25_000 });
  await activate(save, isMobile);
  await expect.poll(saved, { timeout: 25_000 }).toMatchObject({
    osmSnapshot: { bbox: snapshot.bbox },
    objects: [expect.objectContaining({ id: tree.id })],
  });
  await expect(save).toHaveAttribute('data-success', 'true', { timeout: 25_000 });

  const objects = action(page, 'city-objects.open.menu');
  const item = action(page, 'city-objects.select.object');
  const toggle = action(page, 'city-objects.toggle.object-visibility');
  await activate(objects, isMobile);
  await expect(item).toHaveCount(1);
  await activate(item, isMobile);
  const hide = action(page, 'city-topbar.toggle.selected-object-visibility');
  await expect(hide).toHaveAccessibleName(/hide/i);
  await activate(hide, isMobile);
  await expect(hide).toBeHidden();
  await activate(objects, isMobile);
  await expect(toggle).toHaveAccessibleName(/show/i);
  await activate(toggle, isMobile);
  if ((await objects.getAttribute('aria-expanded')) === 'false') await activate(objects, isMobile);
  await expect(toggle).toHaveAccessibleName(/hide/i);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(objects).toBeVisible({ timeout: 25_000 });
  await activate(objects, isMobile);
  await expect(item).toHaveCount(1);
  await expect(toggle).toHaveAccessibleName(/hide/i);
  expect((await saved())?.osmSnapshot?.bbox).toEqual(snapshot.bbox);
});
