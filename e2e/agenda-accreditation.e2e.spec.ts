import { expect, test } from './fixtures/test';
import { db } from './fixtures/db';
import { seedEventParticipant } from './fixtures/domains/events';
import { waitForAppReady } from './fixtures/readiness';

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
