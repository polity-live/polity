import { db } from './fixtures/db';
import { seedEventParticipant } from './fixtures/domains/events';
import { governanceEntityId, seedAgendaSequence } from './fixtures/domains/governance';
import { gotoReady } from './fixtures/domains/groups';
import { seedOrganizedEvent } from './fixtures/seed';
import { expect, test } from './fixtures/test';

test('cancels an event, moves only the selected agenda item and shows the reason after reload @pr @mobile', async ({
  page,
  seed,
  e2eRun,
}) => {
  test.setTimeout(180_000);

  const sql = db();
  const destinationId = governanceEntityId(e2eRun, 'cancellation-destination-event');
  const destinationTitle = `${e2eRun.prefix} Rescheduled decisions`;
  const reason = 'The venue is unavailable';
  e2eRun.registerEntityId(destinationId);
  await seedOrganizedEvent(destinationId, destinationTitle, seed.groupId, seed.userId);
  const [unselectedItem] = await seedAgendaSequence(sql, e2eRun, seed, ['Item to leave in place']);
  e2eRun.registerEntityId(
    await seedEventParticipant(e2eRun.prefix, seed.eventId, seed.groupId, seed.extraUserId)
  );
  await sql`update public.event set event_type = 'open' where id = ${seed.eventId}::uuid`;

  const eventPath = `/event/${seed.eventId}`;
  await gotoReady(page, `${eventPath}/settings`);
  await page.locator('[data-action-id="events.edit.cancel-event.open"]').click();
  const dialog = page.getByRole('dialog', { name: 'Cancel Event' });
  const confirm = dialog.locator('[data-action-id="events.cancel.confirm"]');
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel('Cancellation Reason').fill(reason);
  await dialog
    .getByRole('checkbox', { name: `Reassign Agenda Items: ${seed.agendaItemTitle}` })
    .check({ timeout: 30_000 });
  await expect(confirm).toBeDisabled();
  await dialog.getByRole('combobox', { name: 'Target Event' }).click();
  await page.getByRole('option', { name: new RegExp(destinationTitle) }).click();
  await confirm.click();
  await expect(dialog).toBeHidden({ timeout: 60_000 });

  const [stored] = await sql`
    select source.status, source.cancel_reason, moved.event_id as moved_to, remaining.event_id as remaining_in
    from public.event source
    join public.agenda_item moved on moved.id = ${seed.agendaItemId}::uuid
    join public.agenda_item remaining on remaining.id = ${unselectedItem.id}::uuid
    where source.id = ${seed.eventId}::uuid
  `;
  expect(stored).toMatchObject({
    status: 'cancelled',
    cancel_reason: reason,
    moved_to: destinationId,
    remaining_in: seed.eventId,
  });

  await expect
    .poll(
      async () => {
        const [notification] = await sql`
      select type from public.notification
      where recipient_id = ${seed.extraUserId}::uuid and related_event_id = ${seed.eventId}::uuid
        and type = 'event_cancelled'
    `;
        return notification?.type;
      },
      { timeout: 30_000 }
    )
    .toBe('event_cancelled');

  await gotoReady(page, eventPath);
  await expect(page.getByRole('alert').getByText(reason, { exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.locator('[data-action-id="events.wiki.participation"]')).toHaveCount(0);

  await gotoReady(page, `${eventPath}/settings`);
  await expect(page.locator('#title')).toHaveValue(seed.eventTitle, { timeout: 30_000 });
  await expect(page.locator('[data-action-id="events.edit.cancel-event.open"]')).toHaveCount(0);
});
