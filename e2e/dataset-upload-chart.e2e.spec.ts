import { readFile } from 'node:fs/promises';
import type { Locator, Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { appErrorHttpBody } from '@/features/shared/errors/app-error';
import { expect, test, type E2ERunFixture } from './fixtures/test';
import { db } from './fixtures/db';
import {
  cleanupDatasetFlow,
  getLocalActorAccessToken,
  installDatasetProviderFakes,
  seedDatasetFlow,
} from './fixtures/domains/datasets';
import { gotoReady } from './fixtures/domains/groups';
import { seedAmendmentDocument } from './fixtures/domains/governance';
import { waitForAppReady } from './fixtures/readiness';
import type { SeedData } from './fixtures/seed';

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
      [
        '\uFEFFArea;Amount;Amount;Amount_1;Amount',
        '"North, East";12;14;16;18',
        'South;8;24;26;28',
        '"North, East";6;34;36;38',
      ].join('\r\n')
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
    const sampleResponse = page.waitForResponse(
      response =>
        response.ok() &&
        new URL(response.url()).pathname === '/api/datasets/preview' &&
        response.request().postDataJSON()?.snapshotId === snapshotId,
      { timeout: 45_000 }
    );
    await activate(result);
    const sample = await (await sampleResponse).json();
    expect(sample.rows).toContainEqual({
      Area: 'North, East',
      Amount: '12',
      Amount_2: '14',
      Amount_1: '16',
      Amount_3: '18',
    });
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

test('requires a new CSV after rejecting a replacement file @pr @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(180_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const sql = db();
  const title = `${e2eRun.prefix} Replacement data`;
  const matchingDatasets = () =>
    sql`select id from public.dataset where group_id=${seed.groupId} and title=${title}`;
  const activate = async (control: Locator) => {
    await expect(control).toBeEnabled({ timeout: 35_000 });
    if (isMobile) await control.tap();
    else await control.press('Enter');
  };

  try {
    await seedAmendmentDocument(sql, e2eRun, seed, ['Dataset replacement']);
    await gotoReady(page, `/amendment/${seed.amendmentId}/text`);
    const paragraph = page.locator('[data-slate-editor="true"]').getByText('Dataset replacement');
    await paragraph.click();
    await activate(
      page.getByRole('toolbar').getByRole('button', { name: 'Insert data', exact: true })
    );
    await activate(page.getByRole('button', { name: 'Add a dataset', exact: true }));

    const upload = page.getByRole('dialog', { name: 'Add a dataset' });
    await activate(upload.getByRole('combobox', { name: 'Group' }));
    const group = page.getByRole('option', { name: seed.groupName, exact: true });
    await expect(group).toBeVisible();
    if (isMobile) await group.tap();
    else await group.click();
    const file = upload.getByLabel('Choose CSV or TSV', { exact: true });
    await file.setInputFiles({
      name: 'previous.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('Area,Amount\nOld,1'),
    });
    await expect(upload.getByTestId('dataset-upload-file')).toContainText('previous.csv');
    await upload.getByRole('textbox', { name: 'Dataset title' }).fill(title);

    const rejectedContents = 'This is not the replacement CSV.';
    await file.setInputFiles({
      name: 'rejected.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from(rejectedContents),
    });
    const error = upload.getByRole('alert');
    await expect(error).toContainText('Choose a CSV or TSV file.');
    const submit = upload.getByRole('button', { name: 'Use data', exact: true });
    await expect(upload.getByTestId('dataset-upload-file')).toHaveCount(0);
    await expect(submit).toBeDisabled();
    await expect(upload.getByRole('textbox', { name: 'Dataset title' })).toHaveValue(title);
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      activate(error.locator('[data-action-id="charts.dataset-processing-error.download"]')),
    ]);
    expect(download.suggestedFilename()).toBe('rejected.txt');
    expect(await readFile(await download.path(), 'utf8')).toBe(rejectedContents);
    expect(await matchingDatasets()).toEqual([]);

    await file.setInputFiles({
      name: 'corrected.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('Area,Amount\nNew,25\nSouth,30'),
    });
    await expect(upload.getByTestId('dataset-upload-file')).toContainText('corrected.csv');
    await expect(error).toHaveCount(0);
    const response = page.waitForResponse(
      item =>
        new URL(item.url()).pathname === '/api/datasets/upload' &&
        item.request().method() === 'POST'
    );
    await activate(submit);
    const saved = await response;
    expect(saved.ok()).toBe(true);
    const { datasetId, snapshotId } = await saved.json();
    expect(await matchingDatasets()).toEqual([{ id: datasetId }]);
    const [snapshot] =
      await sql`select row_count from public.dataset_snapshot where id = ${snapshotId}::uuid`;
    expect(Number(snapshot?.row_count)).toBe(2);
    await expect(upload).toBeHidden();
  } finally {
    for (const dataset of await matchingDatasets()) await cleanupDatasetFlow(dataset.id);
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

const opening = 'The public data source is documented below.';
const action = (scope: Locator | Page, id: string) => scope.locator(`[data-action-id="${id}"]`);
const editorLocator = (page: Page) =>
  page.locator('[data-slate-editor="true"][contenteditable="true"]');

async function openDatasetSearch({
  e2eRun,
  isMobile,
  page,
  provider,
  seed,
}: {
  e2eRun: E2ERunFixture;
  isMobile: boolean;
  page: Page;
  provider: 'EUROSTAT' | 'GOVDATA';
  seed: SeedData;
}) {
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const activate = async (control: Locator) => {
    await expect(control).toBeEnabled({ timeout: 36_000 });
    if (isMobile) await control.tap();
    else await control.click();
  };
  const sql = db();
  const { documentId } = await seedAmendmentDocument(sql, e2eRun, seed, [opening]);
  await gotoReady(page, `/amendment/${seed.amendmentId}/text`);
  await activate(editorLocator(page).getByText(opening, { exact: true }));
  await activate(
    page.getByRole('toolbar').getByRole('button', { name: 'Insert data', exact: true })
  );
  const dialog = page.getByRole('dialog');
  await activate(action(dialog, 'charts.data-view.sources.open'));
  await activate(action(page, 'charts.data-view.sources.clear'));
  const source = page.locator(`#data-view-provider-${provider}`);
  await activate(source);
  await expect(source).toBeChecked();
  await activate(action(dialog, 'charts.data-view.sources.open'));

  return {
    activate,
    dialog,
    documentId,
    sample: dialog.locator('section[aria-label="Data sample"]'),
  };
}

async function importTable({
  activate,
  dialog,
  documentId,
  page,
  provider,
  rowCount,
}: {
  activate: (control: Locator) => Promise<void>;
  dialog: Locator;
  documentId: string;
  page: Page;
  provider: 'EUROSTAT' | 'GOVDATA';
  rowCount: number;
}) {
  await activate(action(dialog, 'charts.data-view.use-dataset'));
  await expect(dialog.getByRole('heading', { name: 'Explore and select data' })).toBeVisible();
  const importResponse = page.waitForResponse(
    response =>
      new URL(response.url()).pathname === '/api/datasets/snapshots' &&
      response.request().postDataJSON()?.provider === provider,
    { timeout: 70_000 }
  );
  await activate(action(dialog, 'charts.dataset-explorer.apply'));
  const imported = await importResponse;
  const snapshot = await imported.json();
  expect(imported.ok(), JSON.stringify(snapshot.error)).toBe(true);
  expect(snapshot).toMatchObject({ provider, rowCount });
  const sql = db();
  const [persisted] =
    await sql`select status, row_count from public.dataset_snapshot where id = ${snapshot.snapshotId}::uuid`;
  expect(persisted?.status).toBe('ready');
  expect(Number(persisted?.row_count)).toBe(rowCount);

  await activate(action(dialog, 'charts.data-view.view.table'));
  await activate(action(dialog, 'charts.data-view.save'));
  await expect(dialog).toHaveCount(0);
  await expect
    .poll(
      async () => {
        const [row] = await sql`select content from public.document where id = ${documentId}::uuid`;
        return row?.content;
      },
      { timeout: 36_000 }
    )
    .toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'p',
          children: [expect.objectContaining({ text: opening })],
        }),
        expect.objectContaining({
          type: 'data_view',
          view: 'table',
          source: expect.objectContaining({ provider, snapshotId: snapshot.snapshotId }),
        }),
      ])
    );
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForAppReady(page, 60_000);
  const editor = editorLocator(page);
  await expect(editor).toContainText(opening, { timeout: 36_000 });
  return editor.getByRole('table');
}

test.describe('public catalogue', () => {
  test.afterEach(async ({ seed }) => {
    const sql = db();
    const fixtures = await sql<{ id: string }[]>`
      select id from public.dataset
      where owner_user_id = ${seed.userId}::uuid and (
        (provider = 'GOVDATA' and provider_dataset_id = 'polity-e2e-cycle-counts')
        or (provider = 'EUROSTAT' and provider_dataset_id = 'POLITY_E2E_POPULATION')
      )
    `;
    for (const { id } of fixtures) {
      const files = await sql<{ storage_path: string }[]>`
        select storage_path from public.dataset_snapshot where dataset_id = ${id}::uuid
      `;
      if (files.length) {
        const client = createClient(
          process.env.SUPABASE_URL!,
          process.env.SUPABASE_SERVICE_ROLE_KEY!
        );
        const { error } = await client.storage
          .from('dataset-snapshots')
          .remove(files.map(file => file.storage_path));
        expect(error).toBeNull();
      }
      await cleanupDatasetFlow(id);
    }
  });

  test('imports and renders a GovData CSV above the manual upload row limit @pr @mobile', async ({
    e2eRun,
    isMobile,
    page,
    seed,
  }) => {
    test.setTimeout(240_000);
    const provider = 'GOVDATA';
    const search = await openDatasetSearch({ e2eRun, isMobile, page, provider, seed });
    const { activate, dialog, sample } = search;
    await dialog.getByRole('textbox', { name: 'Search datasets' }).fill('E2E cycle counts');
    await activate(dialog.getByTestId('dataset-result').filter({ hasText: 'E2E cycle counts' }));
    await expect(
      sample.getByRole('table').getByRole('cell', { name: '2024', exact: true })
    ).not.toHaveCount(0, { timeout: 36_000 });

    const table = await importTable({ ...search, page, provider, rowCount: 5_001 });
    await expect(table.getByRole('columnheader', { name: 'Count', exact: true })).toBeVisible({
      timeout: 36_000,
    });
    await expect(table.getByRole('cell', { name: '2024', exact: true })).not.toHaveCount(0);
  });

  test('keeps the download and source selection available when a GovData file is too large @pr @mobile', async ({
    e2eRun,
    isMobile,
    page,
    seed,
  }) => {
    test.setTimeout(180_000);
    const { activate, dialog, sample } = await openDatasetSearch({
      e2eRun,
      isMobile,
      page,
      provider: 'GOVDATA',
      seed,
    });
    const search = dialog.getByRole('textbox', { name: 'Search datasets' });
    await search.fill('E2E cycle counts');
    await activate(dialog.getByTestId('dataset-result').filter({ hasText: 'E2E cycle counts' }));
    await expect(sample.getByRole('table')).toBeVisible({ timeout: 36_000 });
    await page.route(
      '**/api/datasets/snapshots',
      route => route.fulfill({ status: 413, json: appErrorHttpBody('dataset_scope_too_large') }),
      { times: 1 }
    );
    await activate(action(dialog, 'charts.data-view.use-dataset'));
    await activate(action(dialog, 'charts.dataset-explorer.apply'));

    const failure = dialog.getByRole('alert').filter({ hasText: 'This GovData file is too large' });
    await expect(failure).toContainText('Download the original file or select a smaller dataset.');
    await expect(failure.getByRole('button', { name: 'Download complete raw data' })).toBeEnabled();
    await expect(dialog.getByRole('heading', { name: 'E2E cycle counts' })).toBeVisible();
    await expect(action(dialog, 'charts.data-view.use-dataset')).toBeEnabled();
  });

  test('retries Eurostat preview and imports the exact country and year without duplicate titles @pr @mobile', async ({
    e2eRun,
    isMobile,
    page,
    seed,
  }) => {
    test.setTimeout(240_000);
    const provider = 'EUROSTAT';
    const search = await openDatasetSearch({ e2eRun, isMobile, page, provider, seed });
    const { activate, dialog, sample } = search;
    await activate(action(dialog, 'charts.data-view.search.edit-area'));
    const area = page.getByRole('textbox', { name: 'Area', exact: true });
    await area.fill('Germany');
    await activate(
      action(area.locator('xpath=ancestor::form'), 'charts.data-view.search.apply-filter')
    );
    await activate(action(dialog, 'charts.data-view.search.edit-period'));
    const year = page.getByRole('spinbutton', { name: 'From year', exact: true });
    await year.fill('2024');
    await activate(
      action(year.locator('xpath=ancestor::form'), 'charts.data-view.search.apply-filter')
    );
    await expect(dialog.getByRole('button', { name: 'Area: Germany', exact: true })).toBeVisible();
    await expect(
      dialog.getByRole('button', { name: 'Data period: 2024', exact: true })
    ).toBeVisible();

    const code = 'POLITY_E2E_POPULATION';
    const title = 'E2E population by area';
    await dialog.getByRole('textbox', { name: 'Search datasets' }).fill(code);
    const result = dialog.getByTestId('dataset-result').filter({ hasText: title });
    await expect(result.getByText(title, { exact: true })).toHaveCount(1, { timeout: 36_000 });
    await expect(dialog.getByRole('heading', { name: 'Matching datasets (1)' })).toBeVisible();
    await expect(result.getByText('Germany · Period includes 2024')).toBeVisible();

    const previewEndpoint = '**/api/datasets/preview';
    await page.route(
      previewEndpoint,
      route => route.fulfill({ status: 504, json: appErrorHttpBody('dataset_provider_timeout') }),
      { times: 1 }
    );
    await activate(result);
    const details = dialog
      .getByRole('heading', { name: title, exact: true })
      .locator('xpath=../..');
    await expect(details.getByText(title, { exact: true })).toHaveCount(1);
    await expect(sample.getByRole('alert')).toContainText(
      'The data source is taking too long to respond.',
      {
        timeout: 36_000,
      }
    );
    const retryResponse = page.waitForResponse(
      response => response.ok() && response.url().endsWith('/api/datasets/preview'),
      { timeout: 45_000 }
    );
    await activate(sample.getByRole('button', { name: 'Search again', exact: true }));
    const preview = await (await retryResponse).json();
    expect(preview.appliedFilters).toMatchObject({
      area: 'Germany',
      period: { start: 2024, end: 2024 },
    });
    expect(preview.rows).toEqual([{ geo: 'DE', TIME_PERIOD: '2024', OBS_VALUE: '1350' }]);
    await expect(
      sample.getByRole('table').getByRole('cell', { name: '1350', exact: true })
    ).toBeVisible();

    const table = await importTable({ ...search, page, provider, rowCount: 1 });
    await expect(table.getByRole('cell', { name: /^(1,?350)$/ })).toBeVisible({ timeout: 36_000 });
  });
});
