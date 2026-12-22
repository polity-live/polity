import { readFile } from 'node:fs/promises';
import type { Locator } from '@playwright/test';
import { db } from './fixtures/db';
import { gotoReady } from './fixtures/domains/groups';
import { createStudioProject } from './fixtures/studio';
import { expect, test } from './fixtures/test';

const action = (root: Locator, id: string) =>
  root.locator(`[data-action-id="communication-studio.${id}"]`);

test('cancels a Studio video export, keeps it cancelled after reload and exports it again @nightly @mobile', async ({
  e2eRun,
  isMobile,
  page,
}) => {
  test.setTimeout(280_000);
  page.setDefaultTimeout(25_000);
  page.setDefaultNavigationTimeout(65_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const sql = db();
  const title = `${e2eRun.prefix} Video cancellation`;
  try {
    const projectId = await createStudioProject(page, title);
    e2eRun.registerEntityId(projectId);
    const activate = (item: Locator) => (isMobile ? item.tap() : item.press('Enter'));
    const dialog = page.getByRole('dialog', { name: 'Downloads', exact: true });
    const open = async () => {
      await activate(page.getByRole('button', { name: 'Downloads', exact: true }));
      await expect(dialog).toBeVisible({ timeout: 25_000 });
    };
    const queueVideo = async () => {
      await action(dialog, 'studioworkspace.activate.format-2').selectOption('mp4');
      await activate(action(dialog, 'studio-workspace.export-media'));
    };
    const jobs = () => sql`select id,status,format,page_ids,storage_path from public.studio_export
      where project_id=${projectId} order by created_at,id`;
    const cancelled = dialog.getByText(/^MP4 · Cancelled ·/i);
    const cancel = dialog.getByRole('button', { name: 'Cancel', exact: true });

    await open();
    await queueVideo();
    await expect(cancel).toBeVisible({ timeout: 25_000 });
    await expect(cancel).toBeEnabled({ timeout: 25_000 });
    const [original] = await jobs();
    expect(original).toMatchObject({
      format: 'mp4',
      status: expect.stringMatching(/^(queued|running)$/),
    });
    await activate(cancel);
    await expect
      .poll(async () => Array.from(await jobs()), { timeout: 25_000 })
      .toEqual([{ ...original, status: 'cancelled', storage_path: null }]);
    await expect(cancelled).toBeVisible({ timeout: 35_000 });
    await expect(cancel).toBeHidden();

    await gotoReady(page, `/studio/${projectId}`);
    await expect(page.getByRole('textbox', { name: 'Title', exact: true })).toBeVisible({
      timeout: 30_000,
    });
    await open();
    await expect(cancelled).toBeVisible({ timeout: 35_000 });
    await expect(cancelled.locator('..').getByRole('button', { name: 'Download' })).toBeHidden();
    const autoDownload = page.waitForEvent('download', { timeout: 120_000 });
    await queueVideo();
    await expect
      .poll(async () => Array.from(await jobs()), { timeout: 100_000 })
      .toEqual([
        expect.objectContaining({ id: original.id, status: 'cancelled', storage_path: null }),
        expect.objectContaining({
          status: 'completed',
          format: 'mp4',
          page_ids: original.page_ids,
        }),
      ]);
    await expect(cancelled).toBeVisible();
    await expect(dialog.getByText(/^MP4 · Ready ·/i)).toBeVisible({ timeout: 35_000 });
    const download = await autoDownload;
    expect(download.suggestedFilename()).toMatch(/\.mp4$/i);
    const bytes = await readFile(await download.path());
    expect(bytes.toString('ascii', 4, 8)).toBe('ftyp');
    expect(bytes.includes('mdat')).toBe(true);
  } finally {
    await sql`delete from public.studio_project
      where title=${title} and owner_id=${e2eRun.actorId} and group_id is null`;
  }
});

test('shows an incompatible video selection error and recovers after selecting a single frame @nightly @mobile', async ({
  e2eRun,
  isMobile,
  page,
}) => {
  test.setTimeout(280_000);
  page.setDefaultTimeout(25_000);
  page.setDefaultNavigationTimeout(65_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const sql = db();
  const title = `${e2eRun.prefix} Video format recovery`;
  try {
    const projectId = await createStudioProject(page, title);
    e2eRun.registerEntityId(projectId);
    const activate = (item: Locator) => (isMobile ? item.tap() : item.press('Enter'));
    await activate(page.getByRole('button', { name: 'Frame', exact: true }));
    await activate(page.getByRole('menuitem', { name: /^widescreen ·/ }));
    await activate(page.getByRole('button', { name: 'Downloads', exact: true }));
    const dialog = page.getByRole('dialog', { name: 'Downloads', exact: true });
    const choices = action(dialog, 'export.frame.toggle');
    const format = action(dialog, 'studioworkspace.activate.format-2');
    const start = action(dialog, 'studio-workspace.export-media');
    const jobs = () => sql`select status,page_ids,error from public.studio_export
      where project_id=${projectId} and format='mp4' order by created_at,id`;

    await expect(choices).toHaveCount(2, { timeout: 25_000 });
    await format.selectOption('mp4');
    await activate(start);
    await expect
      .poll(async () => Array.from(await jobs()), { timeout: 55_000 })
      .toMatchObject([
        {
          status: 'failed',
          page_ids: [expect.any(String), expect.any(String)],
          error: expect.stringMatching(/same format/i),
        },
      ]);
    await expect(dialog.getByRole('alert').filter({ hasText: /same format/i })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Download', exact: true })).toHaveCount(0);

    const addedFrame = choices.and(
      dialog.getByRole('checkbox', { name: /^(New Frame|Neuer Frame)$/i })
    );
    if (isMobile) await addedFrame.tap();
    else await addedFrame.press('Space');
    await expect(choices.and(dialog.locator('input:checked'))).toHaveCount(1);
    await expect(addedFrame).not.toBeChecked();
    await activate(start);
    await expect
      .poll(async () => Array.from(await jobs()), { timeout: 100_000 })
      .toEqual([
        expect.objectContaining({ status: 'failed' }),
        expect.objectContaining({
          status: 'completed',
          page_ids: [expect.any(String)],
          error: null,
        }),
      ]);
    await expect(dialog.getByText(/^MP4 · Ready ·/i)).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Download', exact: true })).toHaveCount(1);
  } finally {
    await sql`delete from public.studio_project
      where title=${title} and owner_id=${e2eRun.actorId} and group_id is null`;
  }
});
