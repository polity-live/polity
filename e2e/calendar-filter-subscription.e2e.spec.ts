import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures/test';
import { db } from './fixtures/db';
import { gotoReady } from './fixtures/domains/groups';
import { waitForAppReady } from './fixtures/readiness';

test('exports filtered calendar occurrences and disables export without matches @nightly @mobile', async ({
  page,
  seed,
}) => {
  const [recurrence] = await db()`
    with recurring as (
      update public.event
      set start_date = (date_trunc('day', now() at time zone 'UTC') at time zone 'UTC')
            + interval '10 days 12 hours',
          end_date = (date_trunc('day', now() at time zone 'UTC') at time zone 'UTC')
            + interval '10 days 13 hours',
          is_recurring = true,
          recurrence_pattern = 'daily',
          recurrence_rule = 'FREQ=DAILY;COUNT=3'
      where id = ${seed.eventId}::uuid
      returning id, start_date
    ), cancelled as (
      insert into public.event_exception (parent_event_id, original_date, action)
      select id, start_date + interval '24 hours', 'cancelled' from recurring
      returning original_date
    )
    select to_char(recurring.start_date at time zone 'UTC', 'YYYYMMDD"T"HH24MISS"Z"') as first,
      to_char(cancelled.original_date at time zone 'UTC', 'YYYYMMDD"T"HH24MISS"Z"') as skipped,
      to_char((recurring.start_date + interval '48 hours') at time zone 'UTC',
              'YYYYMMDD"T"HH24MISS"Z"') as last
    from recurring cross join cancelled
  `;
  expect(recurrence).toBeDefined();

  await gotoReady(page, '/calendar');
  await page.getByRole('button', { name: 'Cards', exact: true }).click();
  const search = page.getByRole('searchbox');
  await search.fill(seed.eventTitle);
  const occurrence = page.getByRole('button', { name: seed.eventTitle, exact: true });
  await expect(occurrence).toHaveCount(2, { timeout: 45_000 });

  const exportButton = page.locator('[data-action-id="calendar.page.events.export"]');
  await expect(exportButton).toHaveAccessibleName('Export Calendar');
  const [download] = await Promise.all([page.waitForEvent('download'), exportButton.click()]);
  expect(download.suggestedFilename()).toBe('polity-calendar.ics');
  const calendar = (await readFile(await download.path(), 'utf8')).replace(/\r?\n[ \t]/g, '');
  expect(calendar).toContain('BEGIN:VCALENDAR');
  expect(calendar.match(/^BEGIN:VEVENT$/gm)).toHaveLength(2);
  expect(calendar.match(/^DTSTART:(\d{8}T\d{6}Z)$/gm)).toEqual([
    `DTSTART:${recurrence.first}`,
    `DTSTART:${recurrence.last}`,
  ]);
  expect(calendar).not.toContain(`DTSTART:${recurrence.skipped}`);
  expect(calendar).toContain(`SUMMARY:${seed.eventTitle}`);

  await search.fill(`${seed.eventTitle} no matching event`);
  await expect(occurrence).toHaveCount(0);
  await expect(exportButton).toBeDisabled();
});

test('opens a calendar card by title with independent accessible controls @nightly @mobile', async ({
  page,
  seed,
}) => {
  await gotoReady(page, '/calendar');
  await page.getByRole('button', { name: 'Cards', exact: true }).click();
  await page.getByPlaceholder(/Search/i).fill(seed.eventTitle);

  const card = page.locator('[data-action-id="timeline.event.open"]').filter({
    hasText: seed.eventTitle,
  });
  const open = card.getByRole('button', { name: seed.eventTitle, exact: true });
  await expect(open).toBeVisible({ timeout: 30_000 });
  await expect(card).not.toHaveAttribute('role', 'button');
  const { violations } = await new AxeBuilder({ page })
    .include('[data-action-id="timeline.event.open"]')
    .withRules(['nested-interactive'])
    .analyze();
  expect(violations).toEqual([]);

  await open.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/event/${seed.eventId}$`));
});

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
  await expect.poll(subscriptionCount, { timeout: 30_000 }).toBe(1);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  const unsubscribe = page.getByRole('button', { name: 'Unsubscribe', exact: true });
  await expect(unsubscribe).toBeVisible();
  await unsubscribe.click();
  await expect.poll(subscriptionCount, { timeout: 30_000 }).toBe(0);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  await expect(page.getByRole('button', { name: 'Subscribe', exact: true })).toBeVisible();
});
