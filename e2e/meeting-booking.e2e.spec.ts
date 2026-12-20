import { db } from './fixtures/db';
import { waitForAppReady } from './fixtures/readiness';
import { deterministicE2EUuid } from './fixtures/run';
import { expect, test } from './fixtures/test';

test('shows an empty meeting calendar for a profile with unrelated events @nightly @mobile', async ({
  page,
  seed,
}) => {
  await page.goto(`/user/${seed.userId}/meet`, { waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { name: 'All meeting offers', level: 2 })).toBeVisible({
    timeout: 45_000,
  });
  await expect(main.getByText('No meeting offers available', { exact: true })).toBeVisible({
    timeout: 45_000,
  });
  await expect(main.getByText(seed.eventTitle, { exact: true })).toHaveCount(0);
});

test('shows why a future meeting was cancelled without offering a booking @pr @mobile', async ({
  e2eRun,
  page,
  seed,
}) => {
  const meetingId = deterministicE2EUuid(`${e2eRun.prefix}:cancelled-meeting-offer`);
  const title = `${e2eRun.prefix} Cancelled consultation`;
  const reason = 'The host is unavailable';
  e2eRun.registerEntityId(meetingId);
  await db()`
    insert into public.event (
      id, title, status, event_type, meeting_type, is_bookable, max_bookings, attendance_mode,
      visibility, start_date, end_date, timezone, creator_id, cancel_reason, cancelled_at
    ) values (
      ${meetingId}::uuid, ${title}, 'cancelled', 'meeting', 'public-meeting', true, 2, 'offline',
      'public', now() + interval '1 day', now() + interval '1 day 30 minutes', 'Europe/Berlin',
      ${seed.extraUserId}::uuid, ${reason}, now()
    )
  `;

  await page.goto(`/event/${meetingId}`, { waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible({
    timeout: 45_000,
  });
  await expect(page.getByRole('alert').getByText(reason, { exact: true })).toBeVisible();
  await expect(page.locator('[data-action-id="meet.actions.booking.create"]')).toHaveCount(0);
});

test('books a personal meeting, restores the booking, and cancels it @nightly @mobile', async ({
  e2eRun,
  page,
  seed,
  isMobile,
}) => {
  test.setTimeout(240_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 720 });
  const sql = db();
  const meetingId = deterministicE2EUuid(`${e2eRun.prefix}:meeting-offer`);
  const title = `${e2eRun.prefix} Consultation`;
  e2eRun.registerEntityId(meetingId);
  await sql`
    insert into public.event (
      id, title, status, event_type, meeting_type, is_bookable, max_bookings, attendance_mode,
      visibility, start_date, end_date, timezone, creator_id, created_at, updated_at
    ) values (
      ${meetingId}::uuid, ${title}, 'published', 'meeting', 'public-meeting', true, 1, 'offline',
      'public', now() + interval '1 day', now() + interval '1 day 30 minutes', 'Europe/Berlin',
      ${seed.extraUserId}::uuid, now(), now()
    )
  `;

  const bookingCount = async () => {
    const [row] = await sql`
      select count(*)::int as count
      from public.event_participant
      where event_id = ${meetingId}::uuid and user_id = ${seed.userId}::uuid
        and instance_date is null
    `;
    return row?.count;
  };
  await page.goto(`/user/${seed.extraUserId}/meet`, { waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  const offer = page.getByRole('button', { name: title, exact: true });
  await expect(offer).toBeVisible({ timeout: 45_000 });
  if (isMobile) await offer.tap();
  else await offer.press('Enter');

  const dialog = page.getByRole('dialog', { name: 'Book meeting offer' });
  await expect(dialog.getByRole('heading', { name: title, exact: true })).toBeVisible();
  await dialog.locator('[data-action-id="users.meet.booking.confirm"]').click();
  await expect(page.getByText('Meeting booked successfully', { exact: true })).toBeVisible({
    timeout: 45_000,
  });
  await expect.poll(bookingCount, { timeout: 15_000 }).toBe(1);
  await expect(dialog).toBeHidden();

  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  await expect(page.getByRole('tab', { name: /^My booked meetings$/i })).toHaveAttribute(
    'aria-selected',
    'true'
  );
  const bookings = page.getByRole('tabpanel', { name: /^My booked meetings$/i });
  await expect(bookings.getByRole('heading', { name: title, exact: true })).toBeVisible({
    timeout: 45_000,
  });
  await bookings.locator('[data-action-id="timeline.meetup.booking.cancel"]').click();
  await expect(page.getByText('Booking cancelled', { exact: true })).toBeVisible({
    timeout: 45_000,
  });
  await expect.poll(bookingCount, { timeout: 15_000 }).toBe(0);
  await expect(bookings.getByRole('heading', { name: title, exact: true })).toHaveCount(0);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  await expect(page.locator('[data-action-id="timeline.meetup.booking.create"]')).toBeVisible({
    timeout: 45_000,
  });
  await expect(bookings.getByRole('heading', { name: title, exact: true })).toHaveCount(0);
});
