import type { Locator } from '@playwright/test';
import { expect, test } from './fixtures/test';
import { db } from './fixtures/db';
import {
  cleanupDatasetFlow,
  getLocalActorAccessToken,
  installDatasetProviderFakes,
  seedDatasetFlow,
} from './fixtures/domains/datasets';
import { gotoReady } from './fixtures/domains/groups';
import { seedAmendmentDocument } from './fixtures/domains/governance';

test('uploads CSV, creates a projection, and exposes chart points @pr @critical @acceptance', async ({
  e2eUser,
  page,
  seed,
}) => {
  await installDatasetProviderFakes(page);
  const accessToken = await getLocalActorAccessToken(e2eUser);
  await page.goto(`/group/${seed.groupId}/operation#datasets`);
  const upload = await page.evaluate(
    async ({ groupId, token }) => {
      const formData = new FormData();
      formData.set('groupId', groupId);
      formData.set('title', 'E2E climate projection');
      formData.set(
        'file',
        new File(['Year,Value\n2025,10\n2026,14'], 'climate.csv', { type: 'text/csv' })
      );
      const response = await fetch('/api/datasets/upload', {
        method: 'POST',
        headers: { authorization: `Bearer ${token}` },
        body: formData,
      });
      return { ok: response.ok, status: response.status, body: await response.json() };
    },
    { groupId: seed.groupId, token: accessToken }
  );
  expect(upload.ok, JSON.stringify(upload.body)).toBe(true);
  const datasetId = String(upload.body.datasetId);
  const snapshotId = String(upload.body.snapshotId);
  try {
    const projection = await page.evaluate(
      async ({ snapshotId: id, token }) => {
        const response = await fetch(`/api/datasets/${id}/projection`, {
          method: 'POST',
          headers: {
            authorization: `Bearer ${token}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            view: 'chart',
            dimensionColumn: 'Year',
            measureColumn: 'Value',
            aggregation: 'sum',
            filters: {},
            limit: 25,
          }),
        });
        return { ok: response.ok, body: await response.json() };
      },
      { snapshotId, token: accessToken }
    );
    expect(projection.ok, JSON.stringify(projection.body)).toBe(true);
    expect(projection.body.points).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ x: '2025', value: 10 }),
        expect.objectContaining({ x: '2026', value: 14 }),
      ])
    );
    const rows = await db()`select status from public.dataset where id = ${datasetId}::uuid`;
    expect(rows[0]?.status).toBe('active');
  } finally {
    await cleanupDatasetFlow(datasetId);
  }
});

test('recovers from a malformed upload and inserts the corrected data as a chart @pr @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(240_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const activate = async (control: Locator) => {
    await expect(control).toBeEnabled({ timeout: 30_000 });
    if (isMobile) {
      await control.evaluate(element =>
        element.scrollIntoView({ block: 'center', inline: 'nearest' })
      );
      await control.tap({ timeout: 20_000 });
    } else {
      await control.click();
    }
  };
  const title = `Dataset QA ${seed.groupId.slice(0, 8)}.csv`;
  const uploadAction = page.locator('[data-action-id="groups.datasets.upload.file"]');
  const sql = db();
  const datasets = () =>
    sql`select id from public.dataset where group_id=${seed.groupId} and title=${title}`;
  const uploadStatus = async (contents: string) => {
    const chooser = page.waitForEvent('filechooser', { timeout: 30_000 });
    await activate(uploadAction);
    const response = page.waitForResponse(
      item =>
        new URL(item.url()).pathname === '/api/datasets/upload' &&
        item.request().method() === 'POST',
      { timeout: 45_000 }
    );
    await (
      await chooser
    ).setFiles({ name: title, mimeType: 'text/csv', buffer: Buffer.from(contents) });
    return response;
  };

  try {
    await gotoReady(page, `/group/${seed.groupId}/operation#datasets`);
    const rejected = await uploadStatus('Area;Amount\r\n"North, East;12');
    expect(rejected.status()).toBe(400);
    await expect
      .soft(page.getByRole('alert').getByText(/check the delimiters and quotation marks/i))
      .toBeVisible({ timeout: 5000 });
    expect(await datasets()).toEqual([]);

    const accepted = await uploadStatus(
      '\uFEFFArea;Amount\r\n"North, East";12\r\nSouth;8\r\n"North, East";6'
    );
    expect(accepted.ok()).toBe(true);
    const { datasetId, snapshotId } = (await accepted.json()) as {
      datasetId: string;
      snapshotId: string;
    };
    await expect(page.getByText(title, { exact: true })).toBeVisible({ timeout: 35_000 });
    await expect(
      page.getByRole('alert').getByText(/check the delimiters and quotation marks/i)
    ).toHaveCount(0);
    expect(await datasets()).toEqual([{ id: datasetId }]);

    const opening = 'The following chart shows the recorded amounts.';
    const { documentId } = await seedAmendmentDocument(sql, e2eRun, seed, [opening]);
    const editorPath = `/amendment/${seed.amendmentId}/text`;
    await gotoReady(page, editorPath);
    const editor = page.locator('[data-slate-editor="true"][contenteditable="true"]');
    await expect(editor).toContainText(opening, { timeout: 35_000 });
    await activate(editor.getByText(opening, { exact: true }));
    await activate(
      page.getByRole('toolbar').getByRole('button', { name: 'Insert data', exact: true })
    );
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Insert data' })).toBeVisible();
    const search = dialog.getByRole('textbox', { name: 'Search datasets' });
    await search.fill(title);
    const result = dialog.getByText(title, { exact: true });
    await expect(result).toBeVisible({ timeout: 35_000 });
    await activate(result);
    await activate(dialog.locator('[data-action-id="charts.data-view.use-dataset"]'));
    await expect(dialog.getByRole('heading', { name: 'Explore and select data' })).toBeVisible();
    await expect(dialog.getByRole('cell', { name: 'North, East', exact: true })).toHaveCount(2, {
      timeout: 35_000,
    });

    const chartProjection = page.waitForResponse(
      item => {
        if (new URL(item.url()).pathname !== `/api/datasets/${snapshotId}/projection`) return false;
        const body = item.request().postDataJSON() as { view?: string } | null;
        return item.ok() && body?.view === 'chart';
      },
      { timeout: 45_000 }
    );
    await activate(dialog.locator('[data-action-id="charts.dataset-explorer.apply"]'));
    const projected = await (await chartProjection).json();
    expect(projected.points).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ x: 'North, East', value: 18 }),
        expect.objectContaining({ x: 'South', value: 8 }),
      ])
    );
    await activate(dialog.locator('[data-action-id="charts.data-view.save"]'));
    await expect(dialog).toHaveCount(0);
    await expect
      .poll(
        async () => {
          const [row] = await sql`select content from public.document where id=${documentId}`;
          return row?.content;
        },
        { timeout: 35_000 }
      )
      .toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            type: 'p',
            children: [expect.objectContaining({ text: opening })],
          }),
          expect.objectContaining({
            type: 'data_view',
            source: expect.objectContaining({ snapshotId }),
          }),
        ])
      );
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(editor).toContainText(opening, { timeout: 35_000 });
    const savedChart = editor.getByTestId('plate-chart-interaction-surface');
    await expect(savedChart).toBeVisible({ timeout: 35_000 });
    await expect(savedChart.getByText('Amount by Area', { exact: true })).toBeVisible({
      timeout: 35_000,
    });
    await expect(savedChart.locator('svg.recharts-surface')).toBeVisible({ timeout: 35_000 });
  } finally {
    for (const dataset of await datasets()) await cleanupDatasetFlow(dataset.id);
  }
});

test.describe('dataset response ordering', () => {
  // Hold a browser request while both searches still use the local dataset API.
  test.use({ serviceWorkers: 'block' });

  test('keeps the newest group dataset query when an earlier response arrives late @pr @mobile', async ({
    page,
    seed,
    e2eRun,
  }) => {
    const oldQuery = 'qaoldweather';
    const newQuery = 'qanewwater';
    const oldDataset = await seedDatasetFlow(
      `${e2eRun.prefix}-${oldQuery}`,
      seed.userId,
      seed.groupId
    );
    const newDataset = await seedDatasetFlow(
      `${e2eRun.prefix}-${newQuery}`,
      seed.userId,
      seed.groupId
    );
    const oldSearch = (url: URL) =>
      url.pathname === '/api/datasets/search' && url.searchParams.get('q') === oldQuery;
    let releaseOldSearch!: () => void;
    const oldSearchReleased = new Promise<void>(resolve => {
      releaseOldSearch = resolve;
    });
    let requestHeld = false;

    await page.route(oldSearch, async route => {
      requestHeld = true;
      await oldSearchReleased;
      await route.continue().catch(() => undefined);
    });

    try {
      await gotoReady(page, `/group/${seed.groupId}/operation#datasets`);
      const input = page.getByRole('textbox', { name: 'Search datasets' });
      const oldMatch = page.getByText(oldDataset.title, { exact: true });
      const newMatch = page.getByText(newDataset.title, { exact: true });
      await expect(oldMatch).toBeVisible();
      await expect(newMatch).toBeVisible();

      await input.fill(oldQuery);
      await expect.poll(() => requestHeld).toBe(true);
      await input.fill(newQuery);
      await expect(oldMatch).toHaveCount(0);
      await expect(newMatch).toBeVisible();

      const oldResponse = page
        .waitForResponse(response => oldSearch(new URL(response.url())), { timeout: 1_500 })
        .then(
          response => response.finished(),
          () => undefined
        );
      releaseOldSearch();
      await oldResponse;
      await page.evaluate(
        () =>
          new Promise<void>(resolve => {
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
          })
      );

      await expect(newMatch).toBeVisible();
      await expect(oldMatch).toHaveCount(0);
      await expect(input).toHaveValue(newQuery);
    } finally {
      releaseOldSearch();
      await cleanupDatasetFlow(oldDataset.datasetId);
      await cleanupDatasetFlow(newDataset.datasetId);
    }
  });
});
