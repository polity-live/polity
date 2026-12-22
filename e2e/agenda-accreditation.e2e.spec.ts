import { expect, test } from './fixtures/test';
import { db, rejectFixtureWrites } from './fixtures/db';
import { seedEventParticipant } from './fixtures/domains/events';
import { waitForAppReady } from './fixtures/readiness';
import { deterministicE2EUuid } from './fixtures/run';

test('identifies accreditation requests and approves or revokes the selected participant @pr @mobile', async ({
  e2eRun,
  page,
  seed,
}) => {
  test.setTimeout(180_000);
  const sql = db();
  e2eRun.registerEntityId(
    await seedEventParticipant(e2eRun.prefix, seed.eventId, seed.groupId, seed.extraUserId)
  );
  const organizerAccreditationId = crypto.randomUUID();
  const participantAccreditationId = crypto.randomUUID();
  e2eRun.registerEntityId(organizerAccreditationId);
  e2eRun.registerEntityId(participantAccreditationId);
  await sql`
    update public.agenda_item set type = 'accreditation'
    where id = ${seed.agendaItemId}::uuid;
    insert into public.accreditation (id, event_id, agenda_item_id, user_id, status, requested_at)
    values
      (${organizerAccreditationId}::uuid, ${seed.eventId}::uuid, ${seed.agendaItemId}::uuid,
       ${seed.userId}::uuid, 'pending', now()),
      (${participantAccreditationId}::uuid, ${seed.eventId}::uuid, ${seed.agendaItemId}::uuid,
       ${seed.extraUserId}::uuid, 'pending', now());
  `;

  const readStatuses = async () => {
    const [row] = await sql`
      select
        max(status) filter (where id = ${organizerAccreditationId}::uuid) as organizer,
        max(status) filter (where id = ${participantAccreditationId}::uuid) as participant
      from public.accreditation
      where event_id = ${seed.eventId}::uuid
    `;
    return row;
  };
  await page.goto(`/event/${seed.eventId}/agenda/${seed.agendaItemId}`);
  await waitForAppReady(page);
  const name = `${e2eRun.prefix} Fixture User`;
  const approve = page.getByRole('button', { name: `Approve accreditation for ${name}` });
  await expect(approve).toBeVisible({ timeout: 35_000 });
  await approve.click();
  await expect
    .poll(readStatuses, { timeout: 35_000 })
    .toMatchObject({ organizer: 'pending', participant: 'approved' });

  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  const revoke = page.getByRole('button', { name: `Revoke accreditation for ${name}` });
  await expect(revoke).toBeVisible({ timeout: 35_000 });
  await revoke.click();
  await expect
    .poll(readStatuses, { timeout: 35_000 })
    .toMatchObject({ organizer: 'pending', participant: 'revoked' });
});

test('reports a rejected accreditation decision and lets the organizer retry @pr @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(240_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  e2eRun.registerEntityId(
    await seedEventParticipant(e2eRun.prefix, seed.eventId, seed.groupId, seed.extraUserId)
  );
  const id = deterministicE2EUuid(`${e2eRun.prefix}:accreditation:retry`);
  e2eRun.registerEntityId(id);
  const sql = db();
  await sql`
    update public.agenda_item set type = 'accreditation' where id = ${seed.agendaItemId}::uuid;
    insert into public.accreditation (id, event_id, agenda_item_id, user_id, status, requested_at)
    values (${id}::uuid, ${seed.eventId}::uuid, ${seed.agendaItemId}::uuid,
            ${seed.extraUserId}::uuid, 'pending', now());
  `;
  const readStatus = async () => {
    const [row] = await sql`select status from public.accreditation where id = ${id}::uuid`;
    return row?.status;
  };
  await page.goto(`/event/${seed.eventId}/agenda/${seed.agendaItemId}`);
  await waitForAppReady(page);
  const name = `${e2eRun.prefix} Fixture User`;
  const approve = page.getByRole('button', { name: `Approve accreditation for ${name}` });
  const revoke = page.getByRole('button', { name: `Revoke accreditation for ${name}` });
  const activate = () => (isMobile ? approve.tap() : approve.press('Enter'));
  await expect(approve).toBeVisible({ timeout: 35_000 });

  const removeRejection = await rejectFixtureWrites('accreditation', id, [
    { column: 'id', value: id },
    { column: 'status', value: 'approved' },
  ]);
  try {
    await activate();
    await expect(
      page.getByText('The accreditation decision could not be saved.', { exact: true })
    ).toBeVisible({ timeout: 45_000 });
    expect(await readStatus()).toBe('pending');
    await expect(approve).toBeEnabled();
    await expect(revoke).toHaveCount(0);
  } finally {
    await removeRejection();
  }

  await activate();
  await expect.poll(readStatus, { timeout: 35_000 }).toBe('approved');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  await expect(revoke).toBeVisible({ timeout: 35_000 });
  await expect(approve).toHaveCount(0);
});
