import type { Page } from '@playwright/test';

import { db } from './fixtures/db';
import { cleanupDatasetFlow } from './fixtures/domains/datasets';
import { seedAmendmentDocument } from './fixtures/domains/governance';
import { gotoReady } from './fixtures/domains/groups';
import type { SeedData } from './fixtures/seed';
import { expect, test, type E2ERunFixture } from './fixtures/test';

async function importProviderDataset(
  page: Page,
  seed: SeedData,
  run: E2ERunFixture,
  source: { provider: 'EUROSTAT' | 'GOVDATA'; id: string; title: string; observation: string }
) {
  const sql = db();
  const intro = 'Source figures for the transport policy.';
  const { documentId } = await seedAmendmentDocument(sql, run, seed, [intro]);
  const datasets = () => sql<{ id: string; owner_user_id: string }[]>`
    select id, owner_user_id from public.dataset
    where provider = ${source.provider} and provider_dataset_id = ${source.id}
      and created_by_id = ${seed.userId}::uuid
  `;

  try {
    await gotoReady(page, `/amendment/${seed.amendmentId}/text`);
    const editor = page.locator('[data-slate-editor="true"][contenteditable="true"]');
    await editor.getByText(intro, { exact: true }).click();
    await page
      .getByRole('toolbar')
      .getByRole('button', { name: 'Insert data', exact: true })
      .click();
    const dialog = page.getByRole('dialog');
    await dialog.locator('[data-action-id="charts.data-view.sources.open"]').click();
    await page.locator('[data-action-id="charts.data-view.sources.clear"]').click();
    await page.locator('#data-view-provider-' + source.provider).check();
    await page.keyboard.press('Escape');
    await dialog.getByRole('textbox', { name: 'Search datasets' }).fill(source.title);

    const result = dialog
      .locator('[data-action-id="charts.data-view.select-result"]')
      .filter({ hasText: source.title });
    await expect(result).toBeVisible({ timeout: 35_000 });
    await result.click();
    await dialog.locator('[data-action-id="charts.data-view.use-dataset"]').click();
    await expect(dialog.getByRole('heading', { name: 'Explore and select data' })).toBeVisible();
    await expect(dialog.getByRole('cell', { name: source.observation, exact: true })).toBeVisible({
      timeout: 35_000,
    });

    const importResponse = page.waitForResponse(
      response =>
        new URL(response.url()).pathname === '/api/datasets/snapshots' &&
        response.request().method() === 'POST',
      { timeout: 45_000 }
    );
    await dialog.locator('[data-action-id="charts.dataset-explorer.apply"]').click();
    const imported = await importResponse;
    expect(imported.ok()).toBe(true);
    const { datasetId, snapshotId } = (await imported.json()) as {
      datasetId: string;
      snapshotId: string;
    };
    await expect.poll(datasets).toEqual([{ id: datasetId, owner_user_id: seed.userId }]);
    await expect
      .poll(async () => {
        const [row] = await sql`
          select status, row_count::integer as row_count from public.dataset_snapshot where id = ${snapshotId}::uuid
        `;
        return row;
      })
      .toMatchObject({ status: 'ready', row_count: 2 });

    await dialog.locator('[data-action-id="charts.data-view.view.table"]').click();
    await dialog.locator('[data-action-id="charts.data-view.save"]').click();
    await expect(dialog).toHaveCount(0);
    await expect
      .poll(async () => {
        const [row] = await sql`select content from public.document where id = ${documentId}::uuid`;
        return row?.content;
      })
      .toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            type: 'data_view',
            source: expect.objectContaining({ snapshotId }),
          }),
        ])
      );
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(editor).toContainText(intro);
    await expect(editor.getByRole('cell', { name: source.observation, exact: true })).toBeVisible();
  } finally {
    for (const { id } of await datasets()) await cleanupDatasetFlow(id);
  }
}

test('imports a GovData resource and reopens its data table in the saved document @pr', async ({
  e2eRun,
  page,
  seed,
}) => {
  test.setTimeout(180_000);
  await importProviderDataset(page, seed, e2eRun, {
    provider: 'GOVDATA',
    id: 'polity-e2e-transit-counts',
    title: 'Polity Transit Counts',
    observation: '54',
  });
});

test('imports a Eurostat dataset and reopens its data table in the saved document @pr', async ({
  e2eRun,
  page,
  seed,
}) => {
  test.setTimeout(180_000);
  await importProviderDataset(page, seed, e2eRun, {
    provider: 'EUROSTAT',
    id: 'POLITY_E2E_RIDERS',
    title: 'Polity Rail Riders',
    observation: '193',
  });
});
