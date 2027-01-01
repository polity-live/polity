import type { Locator } from '@playwright/test';
import { db, rejectFixtureWrites } from './fixtures/db';
import { gotoReady } from './fixtures/domains/groups';
import { waitForAppReady } from './fixtures/readiness';
import { expect, test } from './fixtures/test';

test('preserves a rejected group document draft and retries without partial records @nightly @mobile', async ({
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(180_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const activate = (item: Locator) => (isMobile ? item.tap() : item.click());
  const path = `/group/${seed.groupId}/editor`;
  const title = 'Draft council briefing';
  const sql = db();
  const saved = () => sql<{ documentId: string | null; collaboratorId: string | null }[]>`
    select document.id as "documentId", collaborator.user_id as "collaboratorId"
    from public.amendment amendment
    left join public.document document on document.amendment_id = amendment.id
    left join public.document_collaborator collaborator on collaborator.document_id = document.id
    where amendment.group_id = ${seed.groupId} and amendment.title = ${title}
  `;

  let clearRejection: (() => Promise<unknown>) | undefined = await rejectFixtureWrites(
    'document_collaborator',
    seed.userId,
    [
      { column: 'user_id', value: seed.userId },
      { column: 'status', value: 'active' },
    ]
  );
  try {
    await gotoReady(page, path);
    const newDocument = page
      .locator('[data-action-id="documents.create.open.empty-header"]')
      .getByRole('button', { name: 'New Document' });
    await activate(newDocument);
    const dialog = page.getByRole('dialog', { name: 'Create New Document' });
    const input = dialog.getByRole('textbox', { name: 'Document Title' });
    const submit = dialog.locator('[data-action-id="documents.create.submit"]');
    await expect(input).toBeFocused();
    await input.fill('   ');
    await expect(submit).toBeDisabled();
    await input.fill(title);
    await activate(submit);

    await expect(page.getByText(/document could not be created/i)).toBeVisible({ timeout: 35_000 });
    expect.soft(await saved()).toEqual([]);
    await expect(input).toHaveValue(title);
    await expect(input).toBeFocused();
    await expect(dialog.getByRole('alert')).toHaveText('Failed to create document');
    await expect(submit).toBeEnabled();

    await clearRejection();
    clearRejection = undefined;
    await activate(submit);
    await expect(page).toHaveURL(new RegExp(`${path}/[0-9a-f-]+$`), { timeout: 35_000 });
    await expect(dialog).toBeHidden();
    const records = await saved();
    expect(records).toEqual([{ documentId: expect.any(String), collaboratorId: seed.userId }]);
    const [persisted] = records;
    expect(page.url()).toContain(`/${persisted.documentId}`);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(page);
    await expect(page.locator('[data-slate-editor]').getByText(title, { exact: true })).toBeVisible(
      { timeout: 35_000 }
    );
    await gotoReady(page, path);
    const link = page.locator(`a[href="${path}/${persisted.documentId}"]`);
    await expect(link).toHaveCount(1);
    await expect(link).toContainText(title);
  } finally {
    await page.close();
    await clearRejection?.();
  }
});
