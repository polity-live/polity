import { db } from './fixtures/db';
import { governanceEntityId } from './fixtures/domains/governance';
import { waitForAppReady } from './fixtures/readiness';
import { expect, test } from './fixtures/test';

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
    await page.route('https://*.tile.openstreetmap.org/**', route => route.abort());
    await page.goto('/home');
    await waitForAppReady(page);
    const rail = page.getByTestId('timeline-rail-column');
    const groupCard = rail.getByRole('article').filter({ hasText: seed.groupName });
    const toggleMap = page.locator('[data-action-id="timeline.map.toggle"]');
    await expect(toggleMap).toHaveAttribute('aria-pressed', 'false');
    await toggleMap.click();
    await expect(toggleMap).toHaveAttribute('aria-pressed', 'true');
    const map = page.getByTestId('civic-timeline-map');
    await expect(map.locator('.leaflet-marker-icon').first()).toBeVisible({ timeout: 60_000 });
    const marker = map.getByRole('button', { name: seed.groupName, exact: true });
    await expect(marker).toBeVisible();

    await marker.press('Enter');
    await expect(groupCard).toHaveAttribute('aria-current', 'true');
    await expect(
      groupCard.getByRole('link', { name: seed.groupName, exact: true })
    ).toHaveAttribute('href', `/group/${seed.groupId}`);

    await page.locator('[data-action-id="timeline.header.filters.open"]').click();
    const filters = page.getByRole('dialog');
    const groupFilter = filters.getByRole('checkbox', { name: 'Group', exact: true });
    await expect(groupFilter).toBeChecked();
    await groupFilter.uncheck();
    await filters.locator('[data-action-id="timeline.filters.close"]').click();
    await expect(marker).toHaveCount(0);
    await expect(groupCard).toHaveCount(0);
  } finally {
    await sql`delete from public.subscriber where id = ${subscriptionId}::uuid`;
  }
});
