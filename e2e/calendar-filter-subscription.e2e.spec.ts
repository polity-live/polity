import { expect, test } from './fixtures/test';
import { db } from './fixtures/db';
import { gotoReady } from './fixtures/domains/groups';
import { waitForAppReady } from './fixtures/readiness';

test('filters calendars and persists subscribing and unsubscribing across reloads @pr @mobile', async ({
  page,
  seed,
}) => {
  await db()`
    delete from public.subscriber
    where subscriber_id = ${seed.userId}::uuid and event_id = ${seed.eventId}::uuid
  `;
  await gotoReady(page, `/group/${seed.groupId}/events`);
  const listView = page.getByRole('button', { name: 'Cards', exact: true });
  await expect(listView).toBeVisible();
  await listView.click();
  const search = page.locator('input[placeholder*="Search" i]:visible');
  await expect(search).toBeVisible();
  await search.fill(seed.eventTitle);
  const eventCard = page
    .locator('[data-action-id="timeline.event.open"]')
    .filter({ hasText: seed.eventTitle });
  await expect(eventCard).toBeVisible({ timeout: 30_000 });
  await eventCard.click();
  await expect(page).toHaveURL(new RegExp(`/event/${seed.eventId}`));
  await page.getByRole('button', { name: 'Subscribe', exact: true }).click();

  const subscriptionCount = async () => {
    const rows = await db()`
        select count(*)::int as count from public.subscriber
        where subscriber_id = ${seed.userId}::uuid and event_id = ${seed.eventId}::uuid
      `;
    return rows[0]?.count ?? 0;
  };
  await expect.poll(subscriptionCount).toBe(1);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  const unsubscribe = page.getByRole('button', { name: 'Unsubscribe', exact: true });
  await expect(unsubscribe).toBeVisible();
  await unsubscribe.click();
  await expect.poll(subscriptionCount).toBe(0);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  await expect(page.getByRole('button', { name: 'Subscribe', exact: true })).toBeVisible();
});
