import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures/test';
import { db } from './fixtures/db';
import { gotoReady } from './fixtures/domains/groups';
import { holdZeroSubscription, waitForAppReady } from './fixtures/readiness';
import { deterministicE2EUuid } from './fixtures/run';
import { seedOrganizedEvent } from './fixtures/seed';

test('fits the calendar loading placeholders within the viewport @pr @mobile', async ({
  isMobile,
  page,
}) => {
  test.setTimeout(155_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 720 });
  const calendarQuery = await holdZeroSubscription(page, 'events.forCalendarWithExceptions');
  const skeleton = page.locator('[data-slot="calendar-page-skeleton"]');
  const controls = page.locator('[data-slot="calendar-controls"]');
  try {
    await page.goto('/calendar');
    await expect.poll(calendarQuery.pending, { timeout: 45_000 }).toBeGreaterThan(0);
    await expect(skeleton).toBeVisible({ timeout: 45_000 });
    await expect(skeleton).toHaveAttribute('aria-busy', 'true');
    await expect(skeleton.getByText('Loading calendar...', { exact: true })).toHaveCount(1);
    await expect(controls).toHaveCount(0);
    const layout = await skeleton.evaluate(element => ({
      viewportWidth: document.documentElement.clientWidth,
      pageWidth: document.documentElement.scrollWidth,
      placeholderRight: Math.max(
        ...[...element.querySelectorAll('[data-slot="skeleton"]')].map(
          placeholder => placeholder.getBoundingClientRect().right
        )
      ),
    }));
    expect(layout.pageWidth).toBe(layout.viewportWidth);
    expect(layout.placeholderRight).toBeLessThanOrEqual(layout.viewportWidth);
  } finally {
    calendarQuery.release();
  }
  await expect(skeleton).toHaveCount(0, { timeout: 45_000 });
  await expect(controls.getByRole('searchbox')).toBeVisible();
});

test('moves to adjacent months from the last day of a longer month @nightly @mobile', async ({
  page,
}) => {
  await gotoReady(page, '/calendar');
  const controls = page.locator('[data-slot="calendar-controls"]');
  await controls.getByRole('button', { name: 'Month', exact: true }).click();
  const month = await page.evaluate(() => {
    const now = new Date();
    return { year: now.getFullYear(), index: now.getMonth() };
  });
  const shortMonthIndex = [1, 3, 5, 8, 10].find(index => index > month.index) ?? 13;
  const longMonthIndex = shortMonthIndex - 1;

  const selectDate = (date: Date) =>
    page.getByRole('button', { name: date.toLocaleDateString('en-US'), exact: true }).click();
  await selectDate(new Date(month.year, month.index, 1));
  for (let index = month.index; index < longMonthIndex; index += 1) {
    await controls.getByRole('button', { name: 'Next', exact: true }).click();
  }
  const lastDay = new Date(month.year, shortMonthIndex, 0);
  await selectDate(lastDay);
  await controls.getByRole('button', { name: 'Next', exact: true }).click();
  const title = (date: Date) =>
    date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  await expect(controls.getByRole('heading', { level: 2 })).toHaveText(
    title(new Date(month.year, shortMonthIndex, 1))
  );

  await controls.getByRole('button', { name: 'Previous', exact: true }).click();
  await expect(controls.getByRole('heading', { level: 2 })).toHaveText(title(lastDay));
});

test('opens the selected filter date in month and week views @nightly @mobile', async ({
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(180_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 720 });
  const eventDate = await page.evaluate(() => {
    const now = new Date();
    const date = new Date(now.getFullYear(), now.getMonth() + 2, 14, 11);
    return {
      start: date.getTime(),
      date: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-14`,
      label: date.toLocaleDateString('en-US'),
      heading: date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
    };
  });
  await db()`
    update public.event
    set start_date = to_timestamp(${eventDate.start / 1000}),
        end_date = to_timestamp(${eventDate.start / 1000}) + interval '1 hour'
    where id = ${seed.eventId}::uuid
  `;

  await gotoReady(page, '/calendar');
  const controls = page.locator('[data-slot="calendar-controls"]');
  await controls.getByRole('button', { name: 'Month', exact: true }).click();
  await expect(controls.getByRole('heading', { level: 2 })).not.toHaveText(eventDate.heading);
  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  const date = page.getByLabel('Date', { exact: true });
  await date.fill(eventDate.date);
  await expect(controls.getByRole('heading', { level: 2 })).toHaveText(eventDate.heading);
  await expect(page.getByRole('button', { name: eventDate.label, exact: true })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await expect(page.getByRole('button', { name: new RegExp(seed.eventTitle) })).toBeVisible();

  await controls.getByRole('button', { name: 'Week', exact: true }).click();
  await expect(date).toHaveValue(eventDate.date);
  await expect(page.getByRole('button', { name: new RegExp(seed.eventTitle) })).toBeVisible();
  await page.getByRole('button', { name: 'Clear date', exact: true }).click();
  await expect(date).toHaveValue('');
  await expect(page.getByRole('button', { name: new RegExp(seed.eventTitle) })).toBeVisible();

  await gotoReady(page, `/group/${seed.groupId}/events`);
  await controls.getByRole('button', { name: 'Month', exact: true }).click();
  await page.getByLabel('Date', { exact: true }).fill(eventDate.date);
  await expect(controls.getByRole('heading', { level: 2 })).toHaveText(eventDate.heading);
  const groupEvent = page.getByRole('button', { name: new RegExp(seed.eventTitle) });
  await expect(groupEvent).toBeVisible();
  if (isMobile) await groupEvent.tap({ timeout: 15_000 });
  else await groupEvent.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/event/${seed.eventId}$`));
});

test('keeps the calendar search usable at narrow widths and restores the compact view @nightly @mobile', async ({
  page,
  seed,
  isMobile,
}) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 720 });
  await gotoReady(page, '/calendar');
  const controls = page.locator('[data-slot="calendar-controls"]');
  const search = controls.getByRole('searchbox');
  await expect(search).toBeVisible();
  const bounds = await search.boundingBox();
  expect(bounds?.width).toBeGreaterThanOrEqual(120);
  await search.fill(seed.eventTitle);
  const compact = controls.getByRole('button', { name: 'Compact view', exact: true });
  await compact.click();
  await expect(compact).toHaveAttribute('aria-pressed', 'true');
  await expect
    .poll(async () => {
      const [preference] = await db()`
        select workspace_preferences #>> '{display,collectionViews,calendar}' as view
        from public.user_preference where user_id = ${seed.userId}::uuid
      `;
      return preference?.view;
    })
    .toBe('compact');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  await expect(compact).toHaveAttribute('aria-pressed', 'true');
});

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
          timezone = 'UTC',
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

test('marks cancelled events and meetings across calendar views and exports only active events @pr @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(180_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const searchTerm = `${e2eRun.prefix} Calendar status`;
  const eventTitle = `${searchTerm} Event`;
  const meetupTitle = `${searchTerm} Meeting`;
  const activeTitle = `${searchTerm} Active`;
  const activeId = deterministicE2EUuid(activeTitle);
  const meetupId = deterministicE2EUuid(meetupTitle);
  const reason = 'The venue is unavailable';
  e2eRun.registerEntityId(activeId);
  e2eRun.registerEntityId(meetupId);
  await seedOrganizedEvent(activeId, activeTitle, seed.groupId, seed.userId);
  await seedOrganizedEvent(meetupId, meetupTitle, seed.groupId, seed.extraUserId);

  const sql = db();
  const [day] = await sql`
    select to_char(date_trunc('day', now() at time zone 'Europe/Berlin') + interval '4 days',
                   'YYYY-MM-DD') as day
  `;
  await sql`
    update public.event
    set title = ${eventTitle}, event_type = 'open',
      start_date = (${day.day}::date + time '09:00') at time zone 'Europe/Berlin',
      end_date = (${day.day}::date + time '10:00') at time zone 'Europe/Berlin'
    where id = ${seed.eventId}::uuid
  `;
  await sql`
    update public.event
    set event_type = 'meeting', status = 'cancelled', cancel_reason = ${reason}, cancelled_at = now(),
      meeting_type = 'public-meeting', is_bookable = true, max_bookings = 1,
      location_url = 'https://meeting.example.test/office-hours',
      start_date = (${day.day}::date + time '11:00') at time zone 'Europe/Berlin',
      end_date = (${day.day}::date + time '12:00') at time zone 'Europe/Berlin'
    where id = ${meetupId}::uuid
  `;
  await sql`
    update public.event
    set start_date = (${day.day}::date + time '14:00') at time zone 'Europe/Berlin',
      end_date = (${day.day}::date + time '15:00') at time zone 'Europe/Berlin'
    where id = ${activeId}::uuid
  `;

  await gotoReady(page, '/calendar');
  const controls = page.locator('[data-slot="calendar-controls"]');
  await controls.getByRole('button', { name: 'Cards', exact: true }).click();
  const search = page.getByRole('searchbox');
  await search.fill(searchTerm);
  const eventCard = page
    .locator('[data-action-id="timeline.event.open"]')
    .filter({ hasText: eventTitle });
  const meetingCard = page
    .locator('[data-action-id="timeline.meetup.open"]')
    .filter({ hasText: meetupTitle });
  await expect(eventCard).toBeVisible({ timeout: 45_000 });
  await expect(meetingCard).toBeVisible();
  await expect(
    eventCard.locator('[data-action-id="timeline.event.participation.menu.open"]')
  ).toBeVisible();

  const organizerPage = await page.context().newPage();
  try {
    await gotoReady(organizerPage, `/event/${seed.eventId}/settings`);
    await organizerPage.locator('[data-action-id="events.edit.cancel-event.open"]').click();
    const dialog = organizerPage.getByRole('dialog', { name: 'Cancel Event' });
    await dialog.getByLabel('Cancellation Reason').fill(reason);
    await dialog.locator('[data-action-id="events.cancel.confirm"]').click();
    await expect(dialog).toBeHidden({ timeout: 45_000 });
  } finally {
    await organizerPage.close();
  }

  await expect
    .soft(eventCard.getByText('Cancelled', { exact: true }))
    .toBeVisible({ timeout: 15_000 });
  await expect.soft(meetingCard.getByText('Cancelled', { exact: true })).toBeVisible();
  await expect.soft(meetingCard.getByText('Available', { exact: true })).toHaveCount(0);
  await expect
    .soft(meetingCard.locator('[data-action-id="timeline.meetup.online.open"]'))
    .toHaveCount(0);
  await expect
    .soft(eventCard.locator('[data-action-id="timeline.event.participation.menu.open"]'))
    .toBeDisabled();

  const exportButton = page.getByRole('button', { name: 'Export Calendar' });
  const [download] = await Promise.all([page.waitForEvent('download'), exportButton.click()]);
  const calendar = await readFile(await download.path(), 'utf8');
  expect(calendar.match(/^BEGIN:VEVENT$/gm)).toHaveLength(1);
  expect(calendar.replace(/\r?\n[ \t]/g, '')).toContain(`SUMMARY:${activeTitle}`);
  await search.fill(eventTitle);
  await expect(exportButton).toBeDisabled();
  await search.fill(searchTerm);

  await controls.getByRole('button', { name: 'Compact view', exact: true }).click();
  for (const title of [eventTitle, meetupTitle]) {
    const row = page.locator('[data-workspace-row]').filter({ hasText: title });
    await expect(row.getByText('Cancelled', { exact: true })).toBeVisible();
  }
  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await page.getByLabel('Date', { exact: true }).fill(day.day);
  for (const view of ['Week', 'Month']) {
    await controls.getByRole('button', { name: view, exact: true }).click();
    for (const title of [eventTitle, meetupTitle]) {
      await expect(
        page.getByRole('button', { name: new RegExp(`${title} Cancelled`) })
      ).toBeVisible();
    }
  }
  const cancelled = page.getByRole('button', { name: new RegExp(`${eventTitle} Cancelled`) });
  if (isMobile) await cancelled.tap();
  else await cancelled.press('Enter');
  await expect(page.getByRole('alert').getByText(reason, { exact: true })).toBeVisible();
});

test('keeps weekly calendar occurrences at the same local time after the clocks change @pr @mobile', async ({
  isMobile,
  page,
  seed,
}) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const afterChange = new Date(Date.UTC(new Date().getUTCFullYear(), 2, 31, 16));
  afterChange.setUTCDate(afterChange.getUTCDate() - afterChange.getUTCDay());
  const beforeChange = new Date(afterChange);
  beforeChange.setUTCDate(beforeChange.getUTCDate() - 7);
  beforeChange.setUTCHours(17);
  const cancelled = new Date(afterChange);
  cancelled.setUTCDate(cancelled.getUTCDate() + 7);
  const end = new Date(beforeChange.getTime() + 60 * 60 * 1000);

  await db().begin(async sql => {
    await sql`
      update public.event
      set start_date = ${beforeChange.toISOString()}, end_date = ${end.toISOString()},
          timezone = 'Europe/Berlin', is_recurring = true, recurrence_pattern = 'weekly',
          recurrence_rule = 'FREQ=WEEKLY;BYDAY=SU;COUNT=3'
      where id = ${seed.eventId}::uuid
    `;
    await sql`
      insert into public.event_exception (parent_event_id, original_date, action)
      values (${seed.eventId}::uuid, ${cancelled.toISOString()}, 'cancelled')
    `;
  });

  await gotoReady(page, '/calendar');
  await page.getByRole('button', { name: 'Cards', exact: true }).click();
  await page.getByRole('searchbox').fill(seed.eventTitle);
  const occurrences = page.getByRole('button', { name: seed.eventTitle, exact: true });
  await expect(occurrences).toHaveCount(2, { timeout: 45_000 });

  const exportButton = page.getByRole('button', { name: 'Export Calendar' });
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    isMobile ? exportButton.tap() : exportButton.press('Enter'),
  ]);
  const calendar = await readFile(await download.path(), 'utf8');
  const calendarDate = (date: Date) => date.toISOString().replace(/[-:]|\.\d{3}/g, '');
  expect(calendar.match(/^DTSTART:(\d{8}T\d{6}Z)$/gm)).toEqual([
    `DTSTART:${calendarDate(beforeChange)}`,
    `DTSTART:${calendarDate(afterChange)}`,
  ]);
  const cards = page.locator('[data-action-id="timeline.event.open"]').filter({ has: occurrences });
  await expect(cards.filter({ hasText: '6:00 PM' })).toHaveCount(2);
});

test('opens a calendar card by title with independent accessible controls @nightly @mobile', async ({
  browserName,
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
    // The card is in the main document and Firefox can stall closing Axe's extra page.
    .setLegacyMode(browserName === 'firefox')
    .include('[data-action-id="timeline.event.open"]')
    .withRules(['nested-interactive', 'color-contrast'])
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
