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
