import type { Locator } from '@playwright/test';
import { db } from './fixtures/db';
import { createStudioProject } from './fixtures/studio';
import { expect, test } from './fixtures/test';

interface Frame {
  id: string;
  type: string;
  name: string;
  visible: boolean;
  parentFrameId: string | null;
  zIndex: number;
}

test('previews saved Studio frames and keeps navigation and close controls in view @nightly @mobile', async ({
  page,
  e2eRun,
  isMobile,
}) => {
  test.setTimeout(220_000);
  page.setDefaultTimeout(18_000);
  page.setDefaultNavigationTimeout(65_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const sql = db();
  const title = `${e2eRun.prefix} Preview with mixed frame sizes`;
  try {
    const projectId = await createStudioProject(page, title);
    e2eRun.registerEntityId(projectId);
    const readFrames = async () => {
      const [row] = await sql`select document from studio_state where project_id=${projectId}`;
      const document = row?.document;
      return ((document?.nodes ?? []) as Frame[])
        .filter(
          frame =>
            frame.type === 'frame' &&
            frame.visible &&
            frame.parentFrameId === null &&
            frame.id !== document.masterLayout.frameId
        )
        .sort((a, b) => a.zIndex - b.zIndex || a.id.localeCompare(b.id));
    };
    const initial = await readFrames();
    expect(initial.length).toBeGreaterThan(0);
    const activate = (item: Locator) => (isMobile ? item.tap() : item.press('Enter'));
    const frameMenu = page.getByRole('button', { name: 'Frame', exact: true });
    const formats = [/^square ·/, /^widescreen ·/];
    for (const [index, format] of formats.entries()) {
      await activate(frameMenu);
      const option = page.getByRole('menuitem', { name: format });
      await expect(option).toBeVisible();
      await activate(option);
      await expect(option).toBeHidden();
      await expect
        .poll(async () => (await readFrames()).length, { timeout: 25_000 })
        .toBe(initial.length + index + 1);
    }
    const frames = await readFrames();

    const opener = page.getByRole('button', { name: 'Open preview', exact: true });
    const dialog = page.getByRole('dialog', { name: 'Preview', exact: true });
    const action = (name: string) =>
      dialog.locator(`[data-action-id="communication-studio.preview.${name}"]`);
    const previous = action('previous');
    const next = action('next');
    const surface = action('advance');
    const close = action('close');
    const counter = dialog.locator('header output');
    const open = async () => {
      await activate(opener);
      await activate(
        page.getByRole('menu').locator('[data-action-id="communication-studio.preview.open"]')
      );
      await expect(dialog).toBeVisible();
    };
    const expectFrame = async (index: number) => {
      await expect(counter).toHaveText(`${index + 1} / ${frames.length}`);
      await expect(dialog.locator('header p')).toHaveText(frames[index].name);
      await expect(close).toBeInViewport({ ratio: 1 });
      expect(
        await surface.evaluate(element => {
          const { left, right } = element.getBoundingClientRect();
          return left >= -1 && right <= (window.visualViewport?.width ?? window.innerWidth) + 1;
        })
      ).toBe(true);
    };

    await open();
    const startIndex = Number((await counter.innerText()).split('/')[0]) - 1;
    await expectFrame(startIndex);
    for (let index = startIndex; index > 0; index--) {
      await page.keyboard.press('ArrowLeft');
      await expectFrame(index - 1);
    }
    await expect(previous).toBeDisabled();
    await activate(next);
    await expectFrame(1);
    await activate(previous);
    await expectFrame(0);
    const position = { x: 45, y: 80 };
    if (isMobile) await surface.tap({ position });
    else await surface.click({ position });
    await expectFrame(1);
    for (let index = 1; index < frames.length - 1; index++) {
      await page.keyboard.press('ArrowRight');
      await expectFrame(index + 1);
    }
    await expect(surface).toBeDisabled();
    await expect(next).toBeDisabled();
    await page.keyboard.press('ArrowRight');
    await expectFrame(frames.length - 1);

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(opener).toBeVisible({ timeout: 25_000 });
    await open();
    await expect(counter).toHaveText(new RegExp(`/ ${frames.length}$`));
    expect(await readFrames()).toEqual(frames);
    await activate(close);
    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();
  } finally {
    await sql`delete from public.studio_project
      where title=${title} and owner_id=${e2eRun.actorId} and group_id is null`;
  }
});
