import { expect, test } from './fixtures/test';
import { db } from './fixtures/db';
import {
  cleanupDatasetFlow,
  getLocalActorAccessToken,
  installDatasetProviderFakes,
  seedDatasetFlow,
} from './fixtures/domains/datasets';
import { gotoReady } from './fixtures/domains/groups';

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
