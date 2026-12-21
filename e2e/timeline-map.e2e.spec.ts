import { db } from './fixtures/db';
import { governanceEntityId } from './fixtures/domains/governance';
import { waitForAppReady } from './fixtures/readiness';
import { expect, test } from './fixtures/test';

const openStreetMapTile = /^https:\/\/(?:[^.]+\.)?tile\.openstreetmap\.org\//;

test('shows accessible timeline map markers and applies the same filters to the map and feed @pr @mobile', async ({
  e2eRun,
  page,
  seed,
}) => {
  test.setTimeout(180_000);

  const sql = db();
  const subscriptionId = governanceEntityId(e2eRun, 'timeline-map-subscription');
  await sql`
    update public."group" set latitude = 52.52, longitude = 13.405 where id = ${seed.groupId}::uuid;
    insert into public.subscriber (id, subscriber_id, group_id)
    values (${subscriptionId}::uuid, ${seed.userId}::uuid, ${seed.groupId}::uuid);
  `;

  try {
    await page.route(openStreetMapTile, route =>
      route.fulfill({
        contentType: 'image/png',
        body: Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a6WQAAAAASUVORK5CYII=',
          'base64'
        ),
      })
    );
    await page.goto('/home');
    await waitForAppReady(page);
    const filterTrigger = page.locator('[data-action-id="timeline.header.filters.open"]');
    const filters = page.getByRole('dialog');
    const closeFilters = filters.locator('[data-action-id="timeline.filters.close"]');
    await filterTrigger.click();
    await expect(
      filters.getByText('Add a location to your profile to filter by distance.')
    ).toBeVisible();
    await expect(filters.getByRole('button', { name: '10 km', exact: true })).toHaveCount(0);
    await closeFilters.click();

    const rail = page.getByTestId('timeline-rail-column');
    const groupCard = rail.getByRole('article').filter({ hasText: seed.groupName });
    const toggleMap = page.locator('[data-action-id="timeline.map.toggle"]');
    await expect(toggleMap).toHaveAttribute('aria-pressed', 'false');
    await toggleMap.click();
    await expect(toggleMap).toHaveAttribute('aria-pressed', 'true');
    const map = page.getByTestId('civic-timeline-map');
    const marker = map.getByRole('button', { name: seed.groupName, exact: true });
    await expect(marker).toBeVisible({ timeout: 60_000 });
    await expect(map.locator('.leaflet-tile-loaded').first()).toHaveAttribute(
      'src',
      /^https:\/\/tile\.openstreetmap\.org\//
    );
    const attribution = map.getByRole('link', { name: 'OpenStreetMap', exact: true });
    await expect(attribution).toBeVisible();
    await expect(attribution).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright');

    await marker.press('Enter');
    await expect(groupCard).toHaveAttribute('aria-current', 'true');
    await expect(
      groupCard.getByRole('link', { name: seed.groupName, exact: true })
    ).toHaveAttribute('href', `/group/${seed.groupId}`);

    await filterTrigger.click();
    const groupFilter = filters.getByRole('checkbox', { name: 'Group', exact: true });
    await expect(groupFilter).toBeChecked();
    await groupFilter.uncheck();
    await closeFilters.click();
    await expect(marker).toHaveCount(0);
    await expect(groupCard).toHaveCount(0);
  } finally {
    await sql`delete from public.subscriber where id = ${subscriptionId}::uuid`;
  }
});

test('filters timeline markers and cards by profile distance and resets the radius @nightly @mobile', async ({
  e2eRun,
  page,
  seed,
}, testInfo) => {
  test.setTimeout(180_000);

  const sql = db();
  const groups = [
    { id: seed.groupId, name: seed.groupName, latitude: 52.55 },
    { id: seed.linkedGroupId, name: seed.linkedGroupName, latitude: 52.67 },
    { id: seed.hierarchicalGroupId, name: seed.hierarchicalGroupName, latitude: 53.62 },
  ].map(group => ({
    ...group,
    subscriptionId: governanceEntityId(e2eRun, `timeline-radius-${group.id}`),
  }));

  await sql`
    update public."user" set latitude = 52.52, longitude = 13.405 where id = ${seed.userId}::uuid;
  `;

  try {
    for (const group of groups) {
      await sql`
        update public."group" set latitude = ${group.latitude}, longitude = 13.405
        where id = ${group.id}::uuid;
        insert into public.subscriber (id, subscriber_id, group_id)
        values (${group.subscriptionId}::uuid, ${seed.userId}::uuid, ${group.id}::uuid);
      `;
    }

    if (testInfo.project.name === 'chromium-mobile') {
      await page.setViewportSize({ width: 320, height: 740 });
    }
    await page.route(openStreetMapTile, route => route.abort());
    await page.goto('/home');
    await waitForAppReady(page);
    const mapToggle = page.locator('[data-action-id="timeline.map.toggle"]');
    const map = page.getByTestId('civic-timeline-map');
    const rail = page.getByTestId('timeline-rail-column');
    const filterTrigger = page.locator('[data-action-id="timeline.header.filters.open"]');
    const filters = page.getByRole('dialog');
    const closeFilters = filters.locator('[data-action-id="timeline.filters.close"]');
    const resetFilters = filters.locator('[data-action-id="timeline.filters.reset"]');
    const marker = (name: string) => map.getByRole('button', { name, exact: true });
    const card = (name: string) =>
      rail.getByRole('article').filter({ has: page.getByRole('link', { name, exact: true }) });

    await mapToggle.click();
    for (const group of groups) {
      await expect(marker(group.name)).toBeVisible({ timeout: 60_000 });
    }
    const farGroup = groups[2];
    await marker(farGroup.name).press('Enter');
    await expect(card(farGroup.name)).toHaveAttribute('aria-current', 'true');

    for (const { radius, matches } of [
      { radius: 10, matches: 1 },
      { radius: 25, matches: 2 },
      { radius: 50, matches: 2 },
      { radius: 100, matches: 2 },
      { radius: 250, matches: 3 },
      { radius: 10, matches: 1 },
    ]) {
      await filterTrigger.click();
      const option = filters.getByRole('button', { name: `${radius} km`, exact: true });
      await option.click();
      await expect(option).toHaveAttribute('aria-pressed', 'true');
      await closeFilters.click();
      for (const [index, group] of groups.entries()) {
        const count = index < matches ? 1 : 0;
        await expect(marker(group.name)).toHaveCount(count);
        await expect(card(group.name)).toHaveCount(count);
      }
    }

    await mapToggle.click();
    await expect(map).toHaveCount(0);
    await expect(card(groups[0].name)).toBeVisible();
    await expect(card(farGroup.name)).toHaveCount(0);
    await mapToggle.click();
    await expect(marker(farGroup.name)).toHaveCount(0);

    await filterTrigger.click();
    await resetFilters.click();
    await expect(filters.getByRole('button', { name: 'All areas', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(resetFilters).toHaveCount(0);
    await closeFilters.click();
    for (const group of groups) {
      await expect(marker(group.name)).toHaveCount(1);
    }
  } finally {
    for (const group of groups) {
      await sql`delete from public.subscriber where id = ${group.subscriptionId}::uuid`;
    }
  }
});
