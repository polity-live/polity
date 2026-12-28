import { readFile } from 'node:fs/promises';
import { expect, test } from './fixtures/test';
import { db } from './fixtures/db';
import { seedEventParticipant } from './fixtures/domains/events';
import { gotoReady } from './fixtures/domains/groups';

test('reschedules an event, notifies the participant, and survives mobile reload @pr @mobile', async ({
  e2eRun,
  page,
  seed,
}) => {
  test.setTimeout(180_000);
  const participantId = await seedEventParticipant(
    e2eRun.prefix,
    seed.eventId,
    seed.groupId,
    seed.extraUserId
  );
  e2eRun.registerEntityId(participantId);
  const sql = db();
  await sql`
    update public.event
    set start_date = (date_trunc('day', start_date at time zone 'Europe/Berlin') + interval '9 hours')
                     at time zone 'Europe/Berlin',
        end_date = (date_trunc('day', start_date at time zone 'Europe/Berlin') + interval '10 hours')
                   at time zone 'Europe/Berlin'
    where id = ${seed.eventId}::uuid
  `;
  await gotoReady(page, `/event/${seed.eventId}/settings`);
  await page.getByRole('tab', { name: /time & series|zeit & serie/i }).click();
  const endTime = page.getByLabel(/end time|endzeit/i);
  await expect(endTime).toBeVisible();
  await endTime.fill('21:00');
  await page.locator('[data-action-id="events.edit.save"]').click();

  await expect(page).toHaveURL(new RegExp(`/event/${seed.eventId}$`), { timeout: 45_000 });
  await expect
    .poll(
      async () => {
        const rows = await sql`
          select type from public.notification
          where recipient_id = ${seed.extraUserId}::uuid
            and related_event_id = ${seed.eventId}::uuid
            and type = 'event_schedule_changed'
          order by created_at desc limit 1
        `;
        return rows[0]?.type ?? null;
      },
      { timeout: 30_000 }
    )
    .toBe('event_schedule_changed');
  const [persistedEvent] = await sql`
    select to_char(end_date at time zone 'Europe/Berlin', 'HH24:MI') as end_time
    from public.event where id = ${seed.eventId}::uuid
  `;
  expect(persistedEvent?.end_time).toBe('21:00');

  await page.reload({ waitUntil: 'domcontentloaded' });
  await gotoReady(page, `/event/${seed.eventId}/settings`);
  await page.getByRole('tab', { name: /time & series|zeit & serie/i }).click();
  await expect(page.getByLabel(/end time|endzeit/i)).toHaveValue('21:00');
});

test('preserves event times and skips schedule alerts when only the title changes @pr @mobile', async ({
  e2eRun,
  page,
  seed,
}) => {
  test.setTimeout(180_000);
  const sql = db();
  e2eRun.registerEntityId(
    await seedEventParticipant(e2eRun.prefix, seed.eventId, seed.groupId, seed.extraUserId)
  );
  await sql`
    update public.event
    set location_type = 'physical',
        start_date = date_trunc('minute', start_date) + interval '47 seconds',
        end_date = date_trunc('minute', end_date) + interval '47 seconds'
    where id = ${seed.eventId}::uuid
  `;
  const readEvent = async () => {
    const [row] = await sql`
      select title, start_date::text, end_date::text
      from public.event where id = ${seed.eventId}::uuid
    `;
    return row;
  };
  const original = await readEvent();
  const title = `${seed.eventTitle} renamed`;
  await gotoReady(page, `/event/${seed.eventId}/settings`);
  await page.locator('#title').fill(title);
  await page.locator('[data-action-id="events.edit.save"]').click();
  await expect(page).toHaveURL(new RegExp(`/event/${seed.eventId}$`), { timeout: 45_000 });

  expect(await readEvent()).toMatchObject({
    title,
    start_date: original?.start_date,
    end_date: original?.end_date,
  });
  const notifications = await sql`
    select id from public.notification
    where recipient_id = ${seed.extraUserId}::uuid and related_event_id = ${seed.eventId}::uuid
      and type = 'event_schedule_changed'
  `;
  expect(notifications).toHaveLength(0);
});

test('preserves a limited event series when renaming and rescheduling it @pr @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(180_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const sql = db();
  e2eRun.registerEntityId(
    await seedEventParticipant(e2eRun.prefix, seed.eventId, seed.groupId, seed.extraUserId)
  );
  const [original] = await sql`
    with series_start as (
      select date_trunc('day', now() at time zone 'Europe/Berlin')
        + interval '10 days 18 hours 47 seconds' as start_local
    ), recurring as (
      update public.event
      set start_date = series_start.start_local at time zone 'Europe/Berlin',
          end_date = (series_start.start_local + interval '1 hour') at time zone 'Europe/Berlin',
          location_type = 'physical',
          attendance_mode = 'offline',
          timezone = 'Europe/Berlin',
          is_recurring = true,
          recurrence_pattern = 'daily',
          recurrence_interval = 1,
          recurrence_rule = 'DTSTART;TZID=Europe/Berlin:'
            || to_char(series_start.start_local, 'YYYYMMDD"T"HH24MISS')
            || E'\nRRULE:FREQ=DAILY;COUNT=3'
      from series_start
      where id = ${seed.eventId}::uuid
      returning id, start_date::text as start_date, recurrence_rule
    ), skipped as (
      insert into public.event_exception (parent_event_id, original_date, action)
      select recurring.id, (series_start.start_local + interval '1 day') at time zone 'Europe/Berlin',
        'cancelled'
      from recurring cross join series_start
      returning id
    )
    select recurring.start_date, recurring.recurrence_rule,
      to_char(series_start.start_local, 'YYYYMMDD') as local_day,
      skipped.id as exception_id
    from recurring cross join series_start cross join skipped
  `;
  e2eRun.registerEntityId(original.exception_id);

  const settings = `/event/${seed.eventId}/settings`;
  const title = `${seed.eventTitle} renamed series`;
  const save = page.locator('[data-action-id="events.edit.save"]');
  const readSeries = async () => {
    const [row] = await sql`
      select title, start_date::text, recurrence_rule, timezone
      from public.event where id = ${seed.eventId}::uuid
    `;
    return row;
  };
  await gotoReady(page, settings);
  const secondEditor = await page.context().newPage();
  if (isMobile) await secondEditor.setViewportSize({ width: 320, height: 740 });
  await gotoReady(secondEditor, settings);
  await secondEditor.getByRole('button', { name: /^(I understand|Ich verstehe)$/i }).click();
  await expect(secondEditor.locator('#title')).toHaveValue(seed.eventTitle);
  await page.locator('#title').fill(title);
  await save.click();
  await expect(page).toHaveURL(new RegExp(`/event/${seed.eventId}$`), { timeout: 45_000 });
  expect(await readSeries()).toMatchObject({
    title,
    start_date: original.start_date,
    recurrence_rule: original.recurrence_rule,
  });
  const alerts = () => sql`
    select id from public.notification
    where recipient_id = ${seed.extraUserId}::uuid and related_event_id = ${seed.eventId}::uuid
      and type = 'event_schedule_changed'
  `;
  expect(await alerts()).toHaveLength(0);

  await secondEditor.getByRole('tab', { name: /time & series|zeit & serie/i }).click();
  const startTime = secondEditor.getByLabel(/start time|startzeit/i);
  await expect(startTime).toHaveValue('18:00');
  await startTime.fill('18:30');
  await secondEditor.locator('[data-action-id="events.edit.save"]').click();
  await expect(secondEditor).toHaveURL(new RegExp(`/event/${seed.eventId}$`), { timeout: 45_000 });
  expect(await readSeries()).toMatchObject({
    title,
    recurrence_rule: `DTSTART;TZID=Europe/Berlin:${original.local_day}T183000\nRRULE:FREQ=DAILY;COUNT=3`,
    timezone: 'Europe/Berlin',
  });
  await expect.poll(async () => (await alerts()).length, { timeout: 30_000 }).toBe(1);

  await gotoReady(page, '/calendar');
  await page.getByRole('button', { name: 'Cards', exact: true }).click();
  await page.getByRole('searchbox').fill(title);
  await expect(page.getByRole('button', { name: title, exact: true })).toHaveCount(2, {
    timeout: 45_000,
  });
  const exportButton = page.locator('[data-action-id="calendar.page.events.export"]');
  const [download] = await Promise.all([page.waitForEvent('download'), exportButton.click()]);
  const ics = await readFile(await download.path(), 'utf8');
  expect(ics.match(/^BEGIN:VEVENT$/gm)).toHaveLength(2);
  const [expected] = await sql`
    select to_char(date_trunc('day', start_date at time zone 'Europe/Berlin')
                     + interval '18 hours 30 minutes', 'YYYYMMDD"T"HH24MISS') as shifted_local,
      to_char(start_date at time zone 'UTC', 'YYYYMMDD"T"HH24MISS"Z"') as first_utc,
      to_char((((start_date at time zone 'Europe/Berlin') + interval '2 days')
                     at time zone 'Europe/Berlin') at time zone 'UTC', 'YYYYMMDD"T"HH24MISS"Z"') as last_utc
    from public.event where id = ${seed.eventId}::uuid
  `;
  expect(expected.shifted_local).toBe(`${original.local_day}T183000`);
  expect(ics.match(/^DTSTART:(\d{8}T\d{6}Z)$/gm)).toEqual([
    `DTSTART:${expected.first_utc}`,
    `DTSTART:${expected.last_utc}`,
  ]);
});
