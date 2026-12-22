import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import { PDFDocument } from 'pdf-lib';
import { ALPHA_WARNING_SESSION_KEY } from '@/features/shared/constants';
import { db } from './fixtures/db';
import { gotoReady } from './fixtures/domains/groups';
import { expect, test } from './fixtures/test';

const action = (page: Page, id: string) => page.locator(`[data-action-id="event.show.${id}"]`);
const activate = (item: Locator, touch: boolean) => (touch ? item.tap() : item.press('Enter'));

test('opens the Studio, agenda and speaker audience screens @nightly @mobile', async ({
  context,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(180_000);
  page.setDefaultTimeout(20_000);
  await context.addInitScript(
    key => window.sessionStorage.setItem(key, 'true'),
    ALPHA_WARNING_SESSION_KEY
  );
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  await gotoReady(page, `/event/${seed.eventId}/agenda/${seed.agendaItemId}`);
  const start = page.locator('[data-action-id="agendas.toolbar.item.start"]');
  await expect(start).toBeEnabled();
  await activate(start, isMobile);
  await expect
    .poll(
      async () => {
        const [row] =
          await db()`select current_agenda_item_id from public.event where id=${seed.eventId}`;
        return row?.current_agenda_item_id;
      },
      { timeout: 25_000 }
    )
    .toBe(seed.agendaItemId);
  await gotoReady(page, `/event/${seed.eventId}/agenda`);

  for (const [view, query] of [
    ['studio', ''],
    ['agenda', '?mode=agenda'],
    ['speakers', '?mode=speakers'],
  ] as const) {
    await page.bringToFront();
    const launcher = action(page, 'open');
    await expect(launcher).toHaveAttribute('aria-expanded', 'false');
    await activate(launcher, isMobile);
    const link = action(page, `${view}.open`);
    await expect(link).toBeInViewport({ timeout: 15_000 });
    const [screen] = await Promise.all([
      context.waitForEvent('page', { timeout: 25_000 }),
      activate(link, isMobile),
    ]);
    try {
      await expect(screen).toHaveURL(
        url => url.pathname === `/event/${seed.eventId}/presentation` && url.search === query
      );
      const presentation = screen.getByRole('region', { name: 'Event presentation' });
      await expect(presentation).toBeVisible({ timeout: 40_000 });
      if (view === 'agenda') {
        await expect(
          presentation.getByText(seed.agendaItemTitle, { exact: true }).filter({ visible: true })
        ).not.toHaveCount(0, { timeout: 35_000 });
      } else if (view === 'speakers') {
        await expect(
          presentation.getByRole('heading', { name: 'Speaker list', exact: true })
        ).toBeVisible({ timeout: 35_000 });
      } else {
        await expect(presentation.locator('canvas:visible')).not.toHaveCount(0, {
          timeout: 40_000,
        });
      }
    } finally {
      await screen.close();
    }
  }
});

test('keeps the presentation toolbar controls readable against the slide @nightly @a11y @mobile', async ({
  isMobile,
  page,
  seed,
}) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await gotoReady(page, `/event/${seed.eventId}/presentation`);
  const presentation = page.getByRole('region', { name: 'Event presentation' });
  await expect(presentation.locator('canvas:visible')).not.toHaveCount(0, { timeout: 40_000 });
  const controls = action(page, 'controls');
  await expect(controls).toBeVisible();
  await controls.focus();
  await expect(page.locator('.polity-presentation-buttons')).toHaveAttribute(
    'data-visible',
    'true'
  );
  await expect(action(page, 'fullscreen')).toBeVisible();
  const { violations } = await new AxeBuilder({ page })
    .include('[data-action-id="event.show.fullscreen"]')
    .include('[data-action-id="event.show.controls"]')
    .withRules(['color-contrast'])
    .analyze();
  expect(violations).toEqual([]);
});

test('toggles fullscreen and downloads real PNG, PDF and PowerPoint snapshots @nightly @mobile', async ({
  page,
  seed,
  isMobile,
}) => {
  test.setTimeout(360_000);
  page.setDefaultTimeout(25_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await gotoReady(page, `/event/${seed.eventId}/presentation`);
  const controls = action(page, 'controls');
  const claim = action(page, 'claim');
  await expect(controls).toBeVisible({ timeout: 30_000 });
  await expect(claim).toHaveCount(0);
  await activate(controls, isMobile);
  await expect(claim).toBeVisible();
  await activate(controls, isMobile);
  await expect(claim).toHaveCount(0);
  const fullscreen = action(page, 'fullscreen');
  await activate(fullscreen, isMobile);
  await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true);
  await expect(fullscreen).toHaveAccessibleName('Exit fullscreen');
  await activate(fullscreen, isMobile);
  await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(false);

  await activate(controls, isMobile);
  const formatControl = action(page, 'select3.change');
  const snapshot = action(page, 'export');
  const link = action(page, 'export.download');
  await expect(formatControl).toHaveValue('pdf');
  const [project] = await db()`select id from studio_project where event_id=${seed.eventId}`;
  for (const format of ['png', 'pdf', 'pptx'] as const) {
    await formatControl.selectOption(format);
    await expect(snapshot).toBeEnabled({ timeout: 40_000 });
    await activate(snapshot, isMobile);
    const readJob = async () =>
      (
        await db()`select id, status from studio_export where project_id=${project.id} and format=${format}`
      )[0];
    await expect.poll(readJob, { timeout: 90_000 }).toMatchObject({ status: 'completed' });
    const job = await readJob();
    await expect(link).toHaveAttribute('href', `/api/studio/exports/${job.id}`, {
      timeout: 25_000,
    });
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 30_000 }),
      activate(link, isMobile),
    ]);
    expect(await download.failure()).toBeNull();
    expect(download.suggestedFilename().toLowerCase().endsWith(`.${format}`)).toBe(true);
    const bytes = await readFile(await download.path());
    if (format === 'png') {
      expect(bytes.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
      expect(bytes.readUInt32BE(16)).toBeGreaterThan(0);
      expect(bytes.readUInt32BE(20)).toBeGreaterThan(0);
    } else if (format === 'pdf') {
      expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
    } else {
      const deck = unzipSync(bytes);
      expect(Object.keys(deck).filter(name => /^ppt\/slides\/slide\d+\.xml$/.test(name))).toEqual([
        'ppt/slides/slide1.xml',
      ]);
      expect(deck['ppt/presentation.xml']).toBeDefined();
    }
  }
});
