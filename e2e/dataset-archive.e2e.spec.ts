import { expect, test } from './fixtures/test';
import { db } from './fixtures/db';
import { cleanupDatasetFlow, seedDatasetFlow } from './fixtures/domains/datasets';
import { gotoReady } from './fixtures/domains/groups';

test('confirms dataset archiving and removes the dataset from active search @pr @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const fixture = await seedDatasetFlow(e2eRun.prefix, seed.userId, seed.groupId);
  const datasetStatus = async () => {
    const rows =
      await db()`select status from public.dataset where id = ${fixture.datasetId}::uuid`;
    return rows[0]?.status;
  };
  const openArchive = page.getByRole('button', { name: 'Archive dataset', exact: true });
  const confirmation = page.getByRole('alertdialog', { name: 'Archive dataset?' });
  const dataset = page.getByText(fixture.title, { exact: true });
  const search = page.getByRole('textbox', { name: 'Search datasets' });
  const groupDatasetsUrl = `/group/${seed.groupId}/operation#datasets`;

  try {
    await gotoReady(page, groupDatasetsUrl);
    await search.fill(fixture.title);
    await expect(dataset).toBeVisible();
    if (isMobile) await openArchive.tap();
    else await openArchive.click();
    await expect(confirmation).toBeVisible({ timeout: 8_000 });
    await expect(confirmation).toContainText(fixture.title);

    await confirmation.getByRole('button', { name: 'Cancel' }).click();
    await expect(confirmation).toBeHidden();
    await expect(openArchive).toBeFocused();
    await expect(dataset).toBeVisible();
    expect(await datasetStatus()).toBe('active');

    await openArchive.click();
    const confirmArchive = confirmation.getByRole('button', {
      name: 'Archive dataset',
      exact: true,
    });
    if (isMobile) await confirmArchive.tap();
    else await confirmArchive.press('Enter');
    await expect(confirmation).toBeHidden();
    await expect(search).toBeFocused();
    await expect(page.getByText('Dataset archived', { exact: true })).toBeVisible();
    await expect(dataset).toHaveCount(0);
    await expect.poll(datasetStatus).toBe('archived');
    await expect
      .poll(async () => {
        const searchRows = await db()`
          select count(*)::integer as count from public.search_document
          where entity_type = 'dataset' and entity_id = ${fixture.datasetId}::uuid
        `;
        return Number(searchRows[0]?.count ?? 0);
      })
      .toBe(0);

    await page.reload();
    await search.fill(fixture.title);
    await expect(page.getByText('No datasets found', { exact: true })).toBeVisible();
    await expect(dataset).toHaveCount(0);
  } finally {
    await cleanupDatasetFlow(fixture.datasetId);
  }
});
