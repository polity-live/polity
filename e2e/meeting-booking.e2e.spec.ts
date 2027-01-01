import { authenticateActor, removeActorAuthState } from './fixtures/auth';
import { db } from './fixtures/db';
import { waitForAppReady } from './fixtures/readiness';
import { deterministicE2EUuid } from './fixtures/run';
import { expect, test } from './fixtures/test';

test('opens a late meeting on the final day of a shorter month @nightly @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 720 });
  const month = await page.evaluate(() => {
    const now = new Date();
    return { year: now.getFullYear(), index: now.getMonth() };
  });
  const shortMonthIndex = [1, 3, 5, 8, 10].find(index => index > month.index) ?? 13;
  const start = new Date(month.year, shortMonthIndex + 1, 0, 18);
  const title = `${e2eRun.prefix} Last-day consultation`;
  const meetingId = deterministicE2EUuid(`${e2eRun.prefix}:month-end-meeting`);
  e2eRun.registerEntityId(meetingId);
  await db()`
    insert into public.event (
      id, title, status, event_type, meeting_type, is_bookable, max_bookings, attendance_mode,
      visibility, start_date, end_date, timezone, creator_id
    ) values (
      ${meetingId}::uuid, ${title}, 'published', 'meeting', 'public-meeting', true, 1, 'offline',
      'public', to_timestamp(${start.getTime() / 1000}),
      to_timestamp(${start.getTime() / 1000}) + interval '30 minutes', 'Europe/Berlin',
      ${seed.extraUserId}::uuid
    )
  `;

  await page.goto(`/user/${seed.extraUserId}/meet`, { waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  const controls = page.locator('[data-slot="calendar-controls"]');
  await controls.getByRole('tab', { name: 'Month', exact: true }).click();
  const selectDate = (date: Date) =>
    page.getByRole('button', { name: date.toLocaleDateString('en-US', { dateStyle: 'full' }) });
  await selectDate(new Date(month.year, month.index, 1)).click();
  for (let index = month.index; index < shortMonthIndex - 1; index += 1) {
    await controls.getByRole('button', { name: 'Next', exact: true }).click();
  }
  await selectDate(new Date(month.year, shortMonthIndex, 0)).click();
  await controls.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(controls.getByRole('heading', { level: 2 })).toHaveText(
    start.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
  );

  const offer = page.getByRole('button', { name: title, exact: true });
  await expect(offer).toBeVisible({ timeout: 30_000 });
  if (isMobile) await offer.tap({ timeout: 15_000 });
  else await offer.press('Enter');
  await expect(
    page.getByRole('dialog', { name: 'Book meeting offer' }).getByRole('heading', { name: title })
  ).toBeVisible();
});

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

test('updates the last free spot in an open meeting booking dialog @pr @mobile', async ({
  browser,
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(240_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const sql = db();
  const meetingId = crypto.randomUUID();
  const title = `${e2eRun.prefix} Last available spot`;
  const peer = e2eRun.actor('meeting-booker');
  e2eRun.registerEntityId(meetingId);
  await sql`
    insert into public.event (
      id, title, status, event_type, meeting_type, is_bookable, max_bookings, attendance_mode,
      visibility, start_date, end_date, timezone, creator_id, created_at, updated_at
    ) values (
      ${meetingId}, ${title}, 'published', 'meeting', 'public-meeting', true, 1, 'offline',
      'public', now() + interval '1 day', now() + interval '1 day 30 minutes', 'Europe/Berlin',
      ${seed.extraUserId}, now(), now()
    )
  `;
  await authenticateActor(browser, peer);
  const peerContext = await browser.newContext({ storageState: peer.storageStatePath });
  try {
    const peerPage = await peerContext.newPage();
    const url = `/user/${seed.extraUserId}/meet`;
    await page.goto(url);
    await waitForAppReady(page);
    const offer = page.getByRole('button', { name: title, exact: true });
    await expect(offer).toBeVisible({ timeout: 45_000 });
    if (isMobile) await offer.tap();
    else await offer.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Book meeting offer' });
    const confirm = dialog.getByRole('button', { name: 'Confirm Booking', exact: true });
    await expect(confirm).toBeEnabled();

    await peerPage.goto(url);
    await waitForAppReady(peerPage);
    await peerPage.getByRole('button', { name: title, exact: true }).click();
    const peerDialog = peerPage.getByRole('dialog', { name: 'Book meeting offer' });
    await peerDialog.getByRole('button', { name: 'Confirm Booking', exact: true }).click();
    const bookings = async () => {
      const rows = await sql`
        select user_id from public.event_participant where event_id = ${meetingId}
      `;
      return rows.map(row => row.user_id);
    };
    await expect.poll(bookings, { timeout: 45_000 }).toEqual([peer.id]);
    await expect(confirm).toBeDisabled({ timeout: 20_000 });
    await expect(dialog.getByRole('status')).toHaveText('Fully Booked');

    const peerBookings = peerPage.getByRole('tabpanel', { name: 'My booked meetings' });
    await peerBookings.locator('[data-action-id="timeline.meetup.booking.cancel"]').click();
    await expect.poll(bookings, { timeout: 45_000 }).toEqual([]);
    await expect(confirm).toBeEnabled({ timeout: 20_000 });
    await expect(dialog.getByRole('status')).toHaveText('Available');
    if (isMobile) await confirm.tap();
    else await confirm.press('Enter');
    await expect.poll(bookings, { timeout: 45_000 }).toEqual([seed.userId]);
    await expect(dialog).toBeHidden();

    await page.reload();
    await waitForAppReady(page);
    await expect(
      page
        .getByRole('tabpanel', { name: 'My booked meetings' })
        .getByRole('heading', { name: title })
    ).toBeVisible({ timeout: 45_000 });

    await offer.click();
    await expect(dialog.getByRole('status')).toHaveText('You have already booked this meeting.');
    await sql`
      update public.event set status = 'cancelled', cancelled_at = now() where id = ${meetingId}
    `;
    await expect(dialog.getByRole('status')).toHaveText(
      'This meeting is no longer available to book.',
      { timeout: 20_000 }
    );
    await expect(confirm).toBeDisabled();
  } finally {
    await peerContext.close();
    await removeActorAuthState(peer);
  }
});

test('books the local occurrence of a meeting series after the clocks change @pr @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const year = new Date().getUTCFullYear();
  const transitions = [
    new Date(Date.UTC(year, 2, 31, 16)),
    new Date(Date.UTC(year, 9, 31, 17)),
    new Date(Date.UTC(year + 1, 2, 31, 16)),
  ];
  for (const date of transitions) date.setUTCDate(date.getUTCDate() - date.getUTCDay());
  const afterChange = transitions.find(date => date.getTime() > Date.now() + 86_400_000)!;
  const beforeChange = new Date(afterChange);
  beforeChange.setUTCDate(beforeChange.getUTCDate() - 7);
  beforeChange.setUTCHours(afterChange.getUTCMonth() === 2 ? 17 : 16);
  const end = new Date(beforeChange.getTime() + 30 * 60 * 1000);
  const localStart = beforeChange.toISOString().slice(0, 10).replaceAll('-', '') + 'T180000';
  const rule = `DTSTART;TZID=Europe/Berlin:${localStart}\nRRULE:FREQ=WEEKLY;BYDAY=SU;COUNT=2`;
  const meetingId = deterministicE2EUuid(`${e2eRun.prefix}:zoned-meeting`);
  const title = `${e2eRun.prefix} Weekly Consultation`;
  e2eRun.registerEntityId(meetingId);
  const sql = db();
  await sql.begin(async transaction => {
    await transaction`
      insert into public.event (
        id, title, status, event_type, meeting_type, is_bookable, max_bookings, attendance_mode,
        visibility, start_date, end_date, timezone, is_recurring, recurrence_pattern, recurrence_rule,
        creator_id, created_at, updated_at
      ) values (
        ${meetingId}::uuid, ${title}, 'published', 'meeting', 'public-meeting', true, 1, 'offline',
        'public', ${beforeChange.toISOString()}, ${end.toISOString()}, 'Europe/Berlin',
        true, 'weekly', ${rule}, ${seed.extraUserId}::uuid, now(), now()
      )
    `;
    await transaction`
      insert into public.event_exception (parent_event_id, original_date, action)
      values (${meetingId}::uuid, ${beforeChange.toISOString()}, 'cancelled')
    `;
  });

  await page.goto(`/user/${seed.extraUserId}/meet`, { waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  const offer = page.getByRole('button', { name: title, exact: true });
  await expect(offer).toBeVisible({ timeout: 45_000 });
  if (isMobile) await offer.tap();
  else await offer.press('Enter');

  const dialog = page.getByRole('dialog', { name: 'Book meeting offer' });
  await dialog.locator('[data-action-id="users.meet.booking.confirm"]').click();
  await expect(page.getByText('Meeting booked successfully', { exact: true })).toBeVisible({
    timeout: 45_000,
  });
  const bookingInstant = async () => {
    const [row] = await sql`
      select extract(epoch from instance_date)::int as seconds
      from public.event_participant
      where event_id = ${meetingId}::uuid and user_id = ${seed.userId}::uuid
    `;
    return row?.seconds ?? null;
  };
  await expect.poll(bookingInstant, { timeout: 15_000 }).toBe(afterChange.getTime() / 1000);
  const [bookedEvent] = await sql`
    select meeting_booking_counts from public.event where id = ${meetingId}
  `;
  expect(bookedEvent?.meeting_booking_counts).toEqual({ [afterChange.getTime()]: 1 });

  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  const bookings = page.getByRole('tabpanel', { name: /^My booked meetings$/i });
  await expect(bookings.getByRole('heading', { name: title, exact: true })).toBeVisible({
    timeout: 45_000,
  });
  await bookings.locator('[data-action-id="timeline.meetup.booking.cancel"]').click();
  await expect.poll(bookingInstant, { timeout: 15_000 }).toBeNull();
  const [cancelledBookingEvent] = await sql`
    select meeting_booking_counts from public.event where id = ${meetingId}
  `;
  expect(cancelledBookingEvent?.meeting_booking_counts).toEqual({});
});
