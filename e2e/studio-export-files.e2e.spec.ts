import { readFile } from 'node:fs/promises';
import type { Locator, Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { PDFDocument } from 'pdf-lib';
import { db } from './fixtures/db';
import { gotoReady } from './fixtures/domains/groups';
import { createStudioProject } from './fixtures/studio';
import { expect, test } from './fixtures/test';

const action = (root: Page | Locator, id: string) =>
  root.locator(`[data-action-id="communication-studio.${id}"]`);

test('keeps the marked frame through search and exports Canva, Excel, MP4 and the full package @nightly @mobile', async ({
  e2eRun,
  isMobile,
  page,
}) => {
  test.setTimeout(400_000);
  page.setDefaultTimeout(20_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const sql = db();
  const title = `${e2eRun.prefix} Export files`;
  try {
    const projectId = await createStudioProject(page, title);
    e2eRun.registerEntityId(projectId);
    const activate = (item: Locator) => (isMobile ? item.tap() : item.press('Enter'));
    const frames = async () => {
      const [saved] = await sql`select document from studio_state where project_id=${projectId}`;
      const document = saved?.document;
      return (document?.nodes ?? []).filter(
        (node: { id: string; type: string; visible: boolean; parentFrameId: string | null }) =>
          node.type === 'frame' &&
          node.visible &&
          node.parentFrameId === null &&
          node.id !== document.masterLayout.frameId
      ) as { id: string; name: string }[];
    };
    const original = await frames();
    const frameMenu = page.getByRole('button', { name: 'Frame', exact: true });
    await activate(frameMenu);
    await activate(page.getByRole('menuitem', { name: /^widescreen ·/ }));
    await expect
      .poll(async () => (await frames()).length, { timeout: 25_000 })
      .toBe(original.length + 1);
    const savedFrames = await frames();
    const selected = savedFrames.find(
      frame => !original.some(existing => existing.id === frame.id)
    )!;

    const openDownloads = () =>
      activate(page.getByRole('button', { name: 'Downloads', exact: true }));
    await openDownloads();
    const dialog = page.getByRole('dialog', { name: 'Downloads', exact: true });
    const search = action(dialog, 'export.frames.search');
    const selections = action(dialog, 'export.frame.toggle');
    const formatControl = action(dialog, 'studioworkspace.activate.format-2');
    const exportButton = action(dialog, 'studio-workspace.export-media');
    const toggle = (choice: Locator) => (isMobile ? choice.tap() : choice.press('Space'));
    await expect(selections).toHaveCount(savedFrames.length, { timeout: 25_000 });
    await search.fill('a nonexistent Studio frame');
    await expect(selections).toHaveCount(0);
    await search.clear();
    for (const choice of await selections.all()) await toggle(choice);
    await expect(exportButton).toBeDisabled();
    await search.fill(selected.name);
    const selectedChoice = dialog.getByRole('checkbox', { name: selected.name, exact: true });
    await toggle(selectedChoice);
    await search.clear();
    await expect(selectedChoice).toBeChecked();
    await expect(dialog.getByRole('checkbox', { checked: true })).toHaveCount(1);

    const resultRows = (format: string) =>
      sql`select status,page_ids from studio_export where project_id=${projectId} and format=${format}`;
    const downloads = (label: string) =>
      dialog
        .getByText(new RegExp(`^${label} ·`))
        .locator('..')
        .getByRole('button', { name: 'Download', exact: true });

    for (const [format, label, extension] of [
      ['canva', 'CANVA', 'zip'],
      ['xlsx', 'XLSX', 'xlsx'],
      ['mp4', 'MP4', 'mp4'],
      ['zip', 'ALL', 'zip'],
    ] as const) {
      await formatControl.selectOption(format);
      await activate(exportButton);
      await expect
        .poll(async () => Array.from(await resultRows(format)), { timeout: 100_000 })
        .toEqual([{ status: 'completed', page_ids: [selected.id] }]);
      const downloadButton = downloads(label);
      await expect(downloadButton).toBeVisible({ timeout: 25_000 });
      const [file] = await Promise.all([
        page.waitForEvent('download', { timeout: 25_000 }),
        activate(downloadButton),
      ]);
      expect(await file.failure()).toBeNull();
      expect(file.suggestedFilename().endsWith(`.${extension}`)).toBe(true);
      const bytes = await readFile(await file.path());
      if (format === 'mp4') {
        expect(bytes.toString('ascii', 4, 8)).toBe('ftyp');
        expect(bytes.includes('moov')).toBe(true);
        expect(bytes.includes('mdat')).toBe(true);
      } else {
        const contents = unzipSync(bytes);
        if (format === 'xlsx') {
          expect(contents['xl/workbook.xml']).toBeDefined();
          expect(contents['xl/worksheets/sheet1.xml']).toBeDefined();
        } else if (format === 'canva') {
          expect(contents['Canva-Import.md']).toBeDefined();
          const deck = Object.keys(contents).find(name => name.endsWith('.pptx'))!;
          expect(
            Object.keys(unzipSync(contents[deck])).filter(name =>
              /^ppt\/slides\/slide\d+\.xml$/.test(name)
            )
          ).toHaveLength(1);
        } else {
          expect(contents['Kampagnenplan.xlsx']).toBeDefined();
          expect(contents['Canva/Canva-Import.md']).toBeDefined();
          const project = JSON.parse(strFromU8(contents['Polity-Projekt.json']));
          expect(project.nodes.some((node: { id: string }) => node.id === selected.id)).toBe(true);
          expect(
            project.nodes.some((node: { id: string }) =>
              original.some(frame => frame.id === node.id)
            )
          ).toBe(false);
          const pdf = Object.keys(contents).find(name => name.endsWith('.pdf'))!;
          expect((await PDFDocument.load(contents[pdf])).getPageCount()).toBe(1);
        }
      }
    }

    await gotoReady(page, `/studio/${projectId}`);
    await expect(page.getByRole('textbox', { name: 'Title', exact: true })).toBeVisible({
      timeout: 25_000,
    });
    await openDownloads();
    for (const label of ['CANVA', 'XLSX', 'MP4', 'ALL']) {
      await expect(downloads(label)).toBeVisible({ timeout: 25_000 });
    }
  } finally {
    await sql`delete from public.studio_project
      where title=${title} and owner_id=${e2eRun.actorId} and group_id is null`;
  }
});
