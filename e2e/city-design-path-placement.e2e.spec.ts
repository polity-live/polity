import type { Locator, Page } from '@playwright/test';
import { createCorridorCityDesignObject } from '@/features/amendments/city-design/logic/cityDesignPlacement';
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

test('measures a map cross-section, moves its endpoint and clears the line @nightly @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(155_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const designId = governanceEntityId(e2eRun, 'city-qa-measurement');
  const sql = db();
  await sql`insert into public.amendment_city_design (id,amendment_id,created_by_id,title,design_state)
    values (${designId},${seed.amendmentId},${seed.userId},'QA map measurement',${sql.json(createEmptyCityDesignState())})`;
  const route = `/amendment/${seed.amendmentId}/citydesign`;
  await gotoReady(page, route);
  const canvas = page.locator('[data-tutorial-anchor="city-design-map-canvas"] canvas').first();
  const tool = page.getByRole('button', { name: 'Measure cross-section' });
  const measurement = page.getByRole('region', { name: 'Cross-section measurement' });
  const length = measurement.getByText('Measuring line', { exact: true }).locator('+ dd');
  const end = page.getByRole('button', { name: 'Move the end of the measuring line' });
  await expect(tool).toBeVisible({ timeout: 25_000 });
  if (isMobile) {
    const multiSelect = page.getByRole('button', { name: 'Multiple selection' });
    const toolbarButton = (await multiSelect.boundingBox())!;
    expect(toolbarButton.x).toBeGreaterThanOrEqual(0);
    await multiSelect.tap({ trial: true, timeout: 8_000 });
  }
  await activate(tool, isMobile);
  await expect(tool).toHaveAttribute('aria-pressed', 'true');
  await expect(measurement.getByText(/Place two points/)).toBeVisible();
  if (isMobile) await tool.tap({ trial: true, timeout: 8_000 });

  const bounds = (await canvas.boundingBox())!;
  const measureButton = (await tool.boundingBox())!;
  if (isMobile) expect(measureButton.y + measureButton.height).toBeLessThan(bounds.y);
  else if (bounds.width >= 768) expect(measureButton.y).toBeGreaterThan(bounds.y);
  const y = Math.round(bounds.height * 0.72);
  const place = async (position: { x: number; y: number }) => {
    if (isMobile) await canvas.tap({ position, timeout: 8_000 });
    else await canvas.click({ position, timeout: 8_000 });
  };
  await place({ x: Math.round(bounds.width * 0.37), y });
  await expect(measurement.getByText(/Place the second point/)).toBeVisible();
  await expect(length).toBeHidden();
  await place({ x: Math.round(bounds.width * 0.59), y });
  await expect(length).toHaveText(/^[\d.]+ m$/);
  const initialLength = await length.innerText();
  expect(Number.parseFloat(initialLength)).toBeGreaterThan(0);
  await expect(measurement.getByText(/does not intersect any traffic surfaces/)).toBeVisible();

  if (isMobile) {
    await end.tap({ trial: true, timeout: 8_000 });
    const handle = (await end.boundingBox())!;
    const x = handle.x + handle.width / 2;
    const y = handle.y + handle.height / 2;
    const touch = await page.context().newCDPSession(page);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: x + 24, y }],
    });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await touch.detach();
  } else {
    await end.press('Shift+ArrowRight');
  }
  await expect(length).not.toHaveText(initialLength);

  await activate(page.getByRole('button', { name: 'Remove measuring line' }), isMobile);
  await expect(end).toBeHidden();
  await expect(length).toBeHidden();
  await expect(measurement.getByText(/Place two points/)).toBeVisible();
  await gotoReady(page, route);
  await expect(tool).toHaveAttribute('aria-pressed', 'false');
  await expect(measurement).toBeHidden();
});

test('places street furniture and retains its edited seating capacity after reload @nightly @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(155_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const designId = governanceEntityId(e2eRun, 'city-qa-street-furniture');
  const sql = db();
  await sql`insert into public.amendment_city_design (id,amendment_id,created_by_id,title,design_state)
    values (${designId},${seed.amendmentId},${seed.userId},'QA street furniture',${sql.json(createEmptyCityDesignState())})`;
  const route = `/amendment/${seed.amendmentId}/citydesign`;
  await gotoReady(page, route);
  const furniture = action(page, 'topbar.open.placement-section').and(
    page.getByRole('button', { name: /furniture/i })
  );
  await expect(furniture).toBeVisible({ timeout: 25_000 });
  await activate(furniture, isMobile);
  const bench = action(page, 'topbar.select.placement-tool').filter({ hasText: /^Bench$/ });
  if (isMobile) await bench.tap({ timeout: 10_000 });
  else await bench.click({ timeout: 10_000 });
  await expect(furniture).toHaveAttribute('aria-expanded', 'false');

  const canvas = page.locator('[data-tutorial-anchor="city-design-map-canvas"] canvas').first();
  const bounds = (await canvas.boundingBox())!;
  const position = { x: Math.round(bounds.width * 0.48), y: Math.round(bounds.height * 0.65) };
  if (isMobile) await canvas.tap({ position, timeout: 8_000 });
  else await canvas.click({ position, timeout: 8_000 });

  const objects = action(page, 'objects.open.menu');
  const savedBench = action(page, 'objects.select.object').filter({ hasText: /Bench/ });
  await activate(objects, isMobile);
  await activate(savedBench, isMobile);
  const seats = page.getByRole('textbox', { name: 'Seats' });
  await expect(seats).toHaveValue('3');
  await seats.fill('4.5');
  await seats.press('Tab');
  await expect(seats).toHaveAttribute('aria-invalid', 'true');
  await seats.fill('5');
  await seats.press('Tab');
  await expect(seats).toHaveValue('5');
  await activate(action(page, 'inspector.close.window'), isMobile);
  await activate(action(page, 'topbar.save.design'), isMobile);
  await expect
    .poll(
      async () => {
        const [row] =
          await sql`select design_state from public.amendment_city_design where id=${designId}`;
        return row?.design_state?.objects;
      },
      { timeout: 25_000 }
    )
    .toEqual([
      expect.objectContaining({ type: 'bank', properties: expect.objectContaining({ seats: 5 }) }),
    ]);

  await gotoReady(page, route);
  await activate(objects, isMobile);
  await activate(savedBench, isMobile);
  await expect(seats).toHaveValue('5');
});

test('switches from placement to multiple selection and measures the selected streets without edits @nightly @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(155_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const designId = governanceEntityId(e2eRun, 'city-qa-measurement-modes');
  const streets = [
    createCorridorCityDesignObject({
      id: 'qa-upper-street',
      type: 'street',
      start: { x: -44, z: 27 },
      end: { x: 44, z: 27 },
      width: 6,
    }),
    createCorridorCityDesignObject({
      id: 'qa-lower-street',
      type: 'street',
      start: { x: -44, z: 38 },
      end: { x: 44, z: 38 },
      width: 8,
    }),
  ];
  const sql = db();
  await sql`insert into public.amendment_city_design (id,amendment_id,created_by_id,title,design_state)
    values (${designId},${seed.amendmentId},${seed.userId},'QA measurement modes',${sql.json({ ...createEmptyCityDesignState(), comparisonMode: 'new_design', objects: streets })})`;
  await gotoReady(page, `/amendment/${seed.amendmentId}/citydesign`);

  const canvas = page.locator('[data-tutorial-anchor="city-design-map-canvas"] canvas').first();
  const placeMode = action(page, 'topbar.select.mode-place');
  const selectMode = action(page, 'topbar.select.mode-select');
  const multiSelect = page.getByRole('button', { name: 'Multiple selection', exact: true });
  const measure = page.getByRole('button', { name: 'Measure cross-section', exact: true });
  const panel = page.getByRole('region', { name: 'Cross-section measurement' });
  const widths = panel.getByRole('heading', { name: 'Sum of element widths' });
  const inspectorWidth = page.getByRole('textbox', { name: 'Width', exact: true });
  const save = action(page, 'topbar.save.design');
  await expect(canvas).toHaveAttribute('data-engine', /three\.js/, { timeout: 25_000 });
  await expect(save).toBeDisabled();

  const pickAt = async (relativeY: number) => {
    const bounds = (await canvas.boundingBox())!;
    // The sample streets span this line, which stays clear of the mobile inspector and legend.
    const position = {
      x: Math.round(bounds.width * (isMobile ? 0.03 : 0.4)),
      y: Math.round(bounds.height * relativeY),
    };
    if (isMobile) await canvas.tap({ position, timeout: 8_000 });
    else await canvas.click({ position, timeout: 8_000 });
  };

  await activate(placeMode, isMobile);
  await expect(placeMode).toHaveAttribute('aria-pressed', 'true');
  await activate(multiSelect, isMobile);
  await expect(multiSelect).toHaveAttribute('aria-pressed', 'true');
  await pickAt(0.86);
  await expect(inspectorWidth).toHaveValue('8');
  await expect(placeMode).toHaveAttribute('aria-pressed', 'false');
  await expect(save).toBeDisabled();

  await pickAt(0.73);
  await expect(widths).toBeVisible();
  await expect(panel.getByText('14.00 m', { exact: true })).toBeVisible();
  await pickAt(0.73);
  await expect(widths).toBeHidden();
  await expect(inspectorWidth).toHaveValue('8');

  await activate(measure, isMobile);
  await expect(measure).toHaveAttribute('aria-pressed', 'true');
  await expect(multiSelect).toHaveAttribute('aria-pressed', 'false');
  await pickAt(0.64);
  await pickAt(0.94);
  const covered = panel.getByText('Covered width', { exact: true }).locator('+ dd');
  await expect(covered).toBeVisible();
  const width = Number.parseFloat(await covered.innerText());
  expect(width).toBeGreaterThanOrEqual(14);
  expect(width).toBeLessThan(15.5);
  if (!isMobile) await page.keyboard.press('Delete');
  await expect(save).toBeDisabled();

  await activate(selectMode, isMobile);
  await expect(selectMode).toHaveAttribute('aria-pressed', 'true');
  await expect(measure).toHaveAttribute('aria-pressed', 'false');
  await activate(measure, isMobile);
  await expect(measure).toHaveAttribute('aria-pressed', 'true');
  await activate(placeMode, isMobile);
  await expect(placeMode).toHaveAttribute('aria-pressed', 'true');
  await expect(measure).toHaveAttribute('aria-pressed', 'false');
  await expect(multiSelect).toHaveAttribute('aria-pressed', 'false');
});

test('validates whole lane counts and preserves edited street dimensions after reload @nightly @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(155_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const designId = governanceEntityId(e2eRun, 'city-qa-street-dimensions');
  const road = createCorridorCityDesignObject({
    id: 'qa-street',
    type: 'street',
    start: { x: -25, z: 0 },
    end: { x: 25, z: 0 },
    width: 6,
  });
  const sql = db();
  await sql`insert into public.amendment_city_design (id,amendment_id,created_by_id,title,design_state)
    values (${designId},${seed.amendmentId},${seed.userId},'QA street dimensions',${sql.json({ ...createEmptyCityDesignState(), objects: [road] })})`;
  const route = `/amendment/${seed.amendmentId}/citydesign`;
  await gotoReady(page, route);
  const objects = action(page, 'objects.open.menu');
  const street = page.getByRole('menuitem', { name: 'Residential street qa-str', exact: true });
  const width = page.getByRole('textbox', { name: 'Width', exact: true });
  const length = page.getByRole('textbox', { name: 'Length', exact: true });
  const lanes = page.getByRole('textbox', { name: 'Lanes', exact: true });
  await expect(objects).toBeVisible({ timeout: 25_000 });
  await activate(objects, isMobile);
  await activate(street, isMobile);
  await expect(width).toHaveValue('6');
  await expect(length).toHaveValue('50');
  await expect(lanes).toHaveValue('2');

  await lanes.fill('2.5');
  await lanes.press('Tab');
  await expect(lanes).toHaveAttribute('aria-invalid', 'true');
  await expect(lanes).toHaveAccessibleDescription(/enter a whole number/i);
  await lanes.press('Escape');
  await expect(lanes).toHaveValue('2');
  await expect(lanes).not.toHaveAttribute('aria-invalid');

  await width.fill('7,5');
  await width.press('Tab');
  await length.fill('40');
  await length.press('Tab');
  await lanes.fill('3');
  await lanes.press('Tab');
  await activate(action(page, 'inspector.close.window'), isMobile);
  await activate(action(page, 'topbar.save.design'), isMobile);
  await expect
    .poll(
      async () => {
        const [row] =
          await sql`select design_state from public.amendment_city_design where id=${designId}`;
        return row?.design_state?.objects;
      },
      { timeout: 25_000 }
    )
    .toMatchObject([
      { id: road.id, geometry: { width: 7.5, length: 40 }, properties: { lanes: 3 } },
    ]);

  await gotoReady(page, route);
  await activate(objects, isMobile);
  await activate(street, isMobile);
  await expect(width).toHaveValue('7.5');
  await expect(length).toHaveValue('40');
  await expect(lanes).toHaveValue('3');

  await sql`update public.amendment_city_design
    set design_state = jsonb_set(design_state, '{objects,0,properties,lanes}', '4'::jsonb),
        content_revision = content_revision + 1
    where id = ${designId}`;
  await expect(lanes).toHaveValue('4', { timeout: 25_000 });
  await expect(width).toHaveValue('7.5');
  await expect(length).toHaveValue('40');
});

test('navigates the map by keyboard and touch without consuming shortcuts outside the canvas @nightly @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(155_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const designId = governanceEntityId(e2eRun, 'city-qa-camera-navigation');
  const road = createCorridorCityDesignObject({
    id: 'qa-camera-road',
    type: 'street',
    start: { x: 21, z: 0 },
    end: { x: 39, z: 0 },
    width: 6,
  });
  const sql = db();
  await sql`insert into public.amendment_city_design (id,amendment_id,created_by_id,title,design_state)
    values (${designId},${seed.amendmentId},${seed.userId},'QA camera navigation',${sql.json({ ...createEmptyCityDesignState(), comparisonMode: 'new_design', objects: [road] })})`;
  await gotoReady(page, `/amendment/${seed.amendmentId}/citydesign`);

  const canvas = page.locator('[data-tutorial-anchor="city-design-map-canvas"] canvas').first();
  const measure = page.getByRole('button', { name: 'Measure cross-section', exact: true });
  const camera = action(page, 'topbar.select.mode-camera');
  const start = page.getByRole('button', { name: 'Move the start of the measuring line' });
  const end = page.getByRole('button', { name: 'Move the end of the measuring line' });
  const coordinate = () => end.evaluate(node => node.style.left);
  const distance = async () => {
    const first = (await start.boundingBox())!;
    const second = (await end.boundingBox())!;
    return Math.hypot(second.x - first.x, second.y - first.y);
  };

  await expect(canvas).toHaveAttribute('data-engine', /three\.js/, { timeout: 25_000 });
  await activate(measure, isMobile);
  const bounds = (await canvas.boundingBox())!;
  for (const x of [0.35, 0.6]) {
    const position = { x: Math.round(bounds.width * x), y: Math.round(bounds.height * 0.74) };
    if (isMobile) await canvas.tap({ position });
    else await canvas.click({ position });
  }
  await expect(end).toBeVisible();
  await activate(camera, isMobile);
  await expect(camera).toHaveAttribute('aria-pressed', 'true');
  const before = await coordinate();

  if (!isMobile) {
    // Observe the camera shortcut after it has bubbled past the map controls.
    await page.evaluate(() => {
      window.addEventListener('keydown', event => {
        if (event.key === 'd' || event.key === 'ArrowRight') {
          document.documentElement.dataset.qaCameraKey = `${event.key}:${event.ctrlKey}:${event.defaultPrevented}`;
        }
      });
    });
    await camera.blur();
    await expect(page.locator('body')).toBeFocused();
    await page.keyboard.press('d');
    await expect(page.locator('html')).toHaveAttribute('data-qa-camera-key', 'd:false:false');
    expect(await coordinate()).toBe(before);

    await measure.press('Tab');
    await expect(canvas).toBeFocused();
    await expect(canvas).toHaveAccessibleName('City Design map');
    await page.keyboard.press('Control+ArrowRight');
    await expect(page.locator('html')).toHaveAttribute(
      'data-qa-camera-key',
      'ArrowRight:true:false'
    );
    expect(await coordinate()).toBe(before);
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('html')).toHaveAttribute(
      'data-qa-camera-key',
      'ArrowRight:false:true'
    );
    await expect.poll(coordinate).not.toBe(before);
    const beforeZoom = await distance();
    await page.keyboard.press('=');
    await expect.poll(distance).toBeGreaterThan(beforeZoom);
  } else {
    await expect(canvas).toHaveAccessibleName('City Design map');
    const x = Math.round(bounds.x + bounds.width * 0.48);
    const y = Math.round(bounds.y + bounds.height * 0.7);
    const touch = await page.context().newCDPSession(page);
    try {
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: x + 24, y }],
      });
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: x + 48, y }],
      });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await expect.poll(coordinate).not.toBe(before);

      const beforeZoom = await distance();
      const points = (offset: number) => [
        { x: x - offset, y, id: 0 },
        { x: x + offset, y, id: 1 },
      ];
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(18) });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(25) });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(34) });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await expect.poll(distance).toBeGreaterThan(beforeZoom);
    } finally {
      await touch.detach();
    }
  }

  await activate(action(page, 'objects.open.menu'), isMobile);
  await activate(
    page.getByRole('menuitem', { name: 'Residential street qa-cam', exact: true }),
    isMobile
  );
  const afterNavigation = await coordinate();
  await activate(action(page, 'object-popover.focus.object'), isMobile);
  await expect.poll(coordinate).not.toBe(afterNavigation);
  await expect(action(page, 'topbar.save.design')).toBeDisabled();
});
