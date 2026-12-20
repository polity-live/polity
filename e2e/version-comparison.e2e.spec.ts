import { expect, test } from './fixtures/test';
import { db } from './fixtures/db';
import { waitForAppReady } from './fixtures/readiness';
import { seedAmendmentDocument, seedProcessBranches } from './fixtures/domains/governance';

test('finds document versions and restores the selected revision @nightly @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(180_000);
  page.setDefaultTimeout(20_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const sql = db();
  const original = `${e2eRun.prefix} original version`;
  const revised = `${e2eRun.prefix} revised version`;
  const document = await seedAmendmentDocument(sql, e2eRun, seed, [original, revised]);

  await page.goto(`/amendment/${seed.amendmentId}/text`);
  await waitForAppReady(page);
  await expect(page.locator('[data-slate-editor="true"][contenteditable="true"]')).toContainText(
    revised
  );
  await page.locator('[data-action-id="editor.version.history.open"]').click();

  const history = page.getByRole('dialog');
  await expect(history.getByText('Version 1', { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(history.getByText('Version 2', { exact: true })).toBeVisible();
  const search = history.getByRole('textbox', { name: /Search versions/ });
  await search.fill('  VERSION 1  ');
  await expect(history.getByText('Version 1', { exact: true })).toBeVisible();
  await expect(history.getByText('Version 2', { exact: true })).toHaveCount(0);
  const originalVersionRow = history
    .getByText('Version 1', { exact: true })
    .locator('xpath=ancestor::div[button[@data-action-id="editor.version.restore"]]');
  await expect(originalVersionRow).toHaveCount(1);
  const restore = originalVersionRow.locator('[data-action-id="editor.version.restore"]');
  await expect(restore).toBeInViewport({ ratio: 0.99 });
  await restore.click();

  await expect
    .poll(
      async () => {
        const rows = await sql`
        select content::text as content
        from public.document
        where id = ${document.documentId}::uuid
      `;
        return String(rows[0]?.content ?? '');
      },
      { timeout: 30_000 }
    )
    .toContain(original);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  await expect(page.locator('[data-slate-editor="true"][contenteditable="true"]')).toContainText(
    original
  );
});

test('creates and renames a version without changing the saved document @nightly @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(180_000);
  page.setDefaultTimeout(20_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const sql = db();
  const savedContent = `${e2eRun.prefix} saved paragraph`;
  const { documentId } = await seedAmendmentDocument(sql, e2eRun, seed, [savedContent]);
  const action = (name: string) => `[data-action-id="editor.version.${name}"]`;
  const history = page.locator(action('history.open'));
  const dialog = page.getByRole('dialog');
  const readVersions = () => sql`
    select id, version_number, change_summary, content::text as content
    from public.document_version where document_id = ${documentId}::uuid order by version_number
  `;

  await page.goto(`/amendment/${seed.amendmentId}/text`);
  await waitForAppReady(page);
  await expect(page.locator('[data-slate-editor="true"]')).toContainText(savedContent);
  await page.locator(action('create.open')).click();
  await dialog.getByLabel('Version Title').fill('Cancelled version');
  await dialog.locator(action('create.cancel')).click();
  await expect(dialog).toHaveCount(0);
  expect(await readVersions()).toHaveLength(1);

  const title = 'Review draft';
  await page.locator(action('create.open')).click();
  await dialog.getByLabel('Version Title').fill(title);
  await dialog.locator(action('create.submit')).click();
  await expect(dialog).toHaveCount(0, { timeout: 30_000 });
  await expect.poll(readVersions, { timeout: 30_000 }).toHaveLength(2);
  const [, snapshot] = await readVersions();
  expect(snapshot.content).toContain(savedContent);

  await history.click();
  const edit = dialog.getByText(title, { exact: true }).locator('..').locator(action('title.edit'));
  await edit.click();
  const rename = dialog.getByRole('textbox', { name: 'Version Title', exact: true });
  await expect(rename).toHaveValue(title);
  await rename.fill('Cancelled rename');
  await dialog.locator(action('title.cancel')).click();
  await expect(edit).toBeVisible();
  expect(await readVersions()).toContainEqual(snapshot);

  await edit.click();
  const longTitle = 'ReviewDraft'.repeat(7);
  await rename.fill(longTitle);
  const save = dialog.locator(action('title.save'));
  await expect(save).toBeInViewport({ ratio: 0.99 });
  await save.click();
  await expect.poll(readVersions, { timeout: 30_000 }).toContainEqual({
    ...snapshot,
    change_summary: longTitle,
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  await history.click();
  const renamed = dialog.getByText(longTitle, { exact: true });
  await expect(renamed).toBeVisible({ timeout: 30_000 });
  const renamedRow = renamed.locator(
    'xpath=ancestor::div[button[@data-action-id="editor.version.restore"]]'
  );
  await expect(renamedRow.locator(action('restore'))).toBeInViewport({ ratio: 0.99 });
});

test('compares amendment branches and shows added and removed text @nightly @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(180_000);
  page.setDefaultTimeout(20_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const sql = db();
  const process = await seedProcessBranches(sql, e2eRun, seed, { merged: true });
  await sql`
    update public.amendment_process_branch set document_id = null
    where id = ${process.mainBranchId}::uuid
  `;

  await page.goto(`/amendment/${seed.amendmentId}/text?branch=${process.mainBranchId}`);
  await waitForAppReady(page);
  await page
    .locator('[data-action-id="amendments.branches.toggle.diff"]')
    .click({ timeout: 30_000 });
  const left = page.getByTestId('merge-variant-left-select');
  const right = page.getByTestId('merge-variant-right-select');
  await left.click();
  await page.getByRole('option', { name: `${e2eRun.prefix} Main branch`, exact: true }).click();
  await right.click();
  await page.getByRole('option', { name: `${e2eRun.prefix} Variant branch`, exact: true }).click();
  await expect(page.getByTestId('merge-variant-left-preview')).toContainText('original text');
  await expect(page.getByTestId('merge-variant-right-preview')).toContainText('accepted variant');

  await page.locator('[data-action-id="agendas.merge-comparison.tab.diff"]').click();
  await expect(page.getByTestId('merge-variant-diff-row-remove')).toContainText('original text');
  await expect(page.getByTestId('merge-variant-diff-row-add')).toContainText('accepted variant');
  await left.click();
  await page.getByRole('option', { name: 'Original document', exact: true }).click();
  await expect(page.getByTestId('merge-variant-no-diff')).toBeVisible();
});
