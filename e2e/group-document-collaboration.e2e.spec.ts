import { db } from './fixtures/db';
import { gotoReady, openGroupActorPage, seedActiveMembership } from './fixtures/domains/groups';
import { deterministicE2EUuid } from './fixtures/run';
import { expect, test } from './fixtures/test';

test('creates a group document and shares live edits with a read-only member @pr', async ({
  browser,
  e2eRun,
  page,
  seed,
}) => {
  test.setTimeout(180_000);
  const title = 'Board meeting notes ' + e2eRun.prefix;
  const root = `/group/${seed.groupId}/editor`;
  const member = e2eRun.actor('document-reader');
  const reader = await openGroupActorPage(browser, member);
  const sql = db();
  const createdDocument = async () => {
    const [row] = await sql<{ id: string; amendment_id: string; content: string }[]>`
      select d.id, d.amendment_id, d.content::text as content
      from public.document d
      join public.amendment a on a.id = d.amendment_id
      where a.group_id = ${seed.groupId}::uuid and a.title = ${title}
    `;
    return row;
  };

  try {
    await seedActiveMembership(e2eRun.prefix, seed.groupId, member.id);
    const viewerRole = deterministicE2EUuid(`${e2eRun.prefix}:group-view-role:${seed.groupId}`);
    const right = deterministicE2EUuid(`${e2eRun.prefix}:group-documents-view`);
    await sql`
      insert into public.action_right (id, resource, action, role_id, group_id)
      values (${right}::uuid, 'groupDocuments', 'view', ${viewerRole}::uuid, ${seed.groupId}::uuid)
    `;

    await gotoReady(page, root);
    await page
      .locator('[data-action-id="documents.create.open.empty-header"]')
      .locator('[data-action-id="documents.create.open"]')
      .click();
    const dialog = page.getByRole('dialog', { name: 'Create New Document' });
    await dialog.getByRole('textbox', { name: 'Document Title' }).fill(title);
    await dialog.locator('[data-action-id="documents.create.submit"]').click();
    await expect.poll(createdDocument, { timeout: 30_000 }).toMatchObject({
      id: expect.any(String),
      amendment_id: expect.any(String),
      content: expect.stringContaining(title),
    });
    const document = await createdDocument();
    if (!document) throw new Error('The group document did not persist.');
    const documentPath = root + '/' + document.id;
    await expect(page).toHaveURL(url => url.pathname === documentPath);
    const editor = page.locator('[data-slate-editor="true"]');
    await expect(editor).toContainText(title, { timeout: 30_000 });
    await expect(editor).toHaveAttribute('contenteditable', 'true');

    await gotoReady(reader.page, root);
    const documentLink = reader.page.locator('a[href="' + documentPath + '"]');
    await expect(documentLink).toContainText(title);
    await documentLink.click();
    await expect(reader.page).toHaveURL(url => url.pathname === documentPath);
    const readOnlyEditor = reader.page.locator('[data-slate-editor="true"]');
    await expect(readOnlyEditor).toContainText(title, { timeout: 30_000 });
    await expect(readOnlyEditor).toHaveAttribute('contenteditable', 'false');

    const update = 'Budget approval will be revisited on Friday.';
    await editor.press('Control+End');
    await editor.pressSequentially(update);
    await expect
      .poll(async () => (await createdDocument())?.content, { timeout: 30_000 })
      .toContain(update);
    await expect(readOnlyEditor).toContainText(update, { timeout: 30_000 });

    await reader.page.reload({ waitUntil: 'domcontentloaded' });
    await expect(readOnlyEditor).toContainText(update, { timeout: 30_000 });
    await expect(readOnlyEditor).toHaveAttribute('contenteditable', 'false');
  } finally {
    await reader.close();
    const row = await createdDocument();
    if (row) {
      e2eRun.registerEntityId(row.id);
      e2eRun.registerEntityId(row.amendment_id);
    }
  }
});
