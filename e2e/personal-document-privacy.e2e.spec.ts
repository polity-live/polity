import { db } from './fixtures/db';
import { seedAmendmentDocument } from './fixtures/domains/governance';
import { gotoReady, openGroupActorPage } from './fixtures/domains/groups';
import { expect, test } from './fixtures/test';

test('saves a personal draft and keeps it inaccessible to another account @pr', async ({
  browser,
  e2eRun,
  page,
  seed,
}) => {
  test.setTimeout(150_000);
  const sql = db();
  const original = 'Personal planning notes.';
  const edit = ' Draft budget for the next meeting.';
  const { documentId } = await seedAmendmentDocument(sql, e2eRun, seed, [original]);
  await sql`
    update public.amendment set group_id = null, visibility = 'private'
    where id = ${seed.amendmentId}::uuid
  `;
  const path = `/user/${seed.userId}/editor/${documentId}`;
  await gotoReady(page, path);
  const editor = page.locator('[data-slate-editor="true"][contenteditable="true"]');
  await expect(editor).toContainText(original);
  await editor.getByText(original, { exact: true }).click();
  await editor.press('ControlOrMeta+End');
  await page.keyboard.insertText(edit);
  await expect
    .poll(
      async () => {
        const [row] = await sql`
        select content::text as content from public.document where id = ${documentId}::uuid
      `;
        return row?.content;
      },
      { timeout: 30_000 }
    )
    .toContain(original + edit);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(editor).toContainText(original + edit);

  const other = await openGroupActorPage(browser, e2eRun.actor('draft-reader'));
  try {
    await gotoReady(other.page, path);
    await expect(
      other.page.locator('[data-action-id="auth.access-denied.history.back"]')
    ).toBeVisible();
    await expect(other.page.getByText(original + edit, { exact: false })).toHaveCount(0);
    await expect(other.page.locator('[data-slate-editor="true"]')).toHaveCount(0);
  } finally {
    await other.close();
  }
});
