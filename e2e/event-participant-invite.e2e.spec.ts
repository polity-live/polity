import { expect, test } from './fixtures/test';
import { db } from './fixtures/db';
import { eventActors, resetEventParticipant } from './fixtures/domains/events';
import { governanceEntityId } from './fixtures/domains/governance';
import { gotoReady, openGroupActorPage } from './fixtures/domains/groups';

test('participant opens a private event while invited, accepts, and remains listed @pr', async ({
  browser,
  e2eRun,
  page,
  seed,
}) => {
  const participant = e2eRun.actor(eventActors.participant);
  const participantHandle = `e2e-${participant.id.slice(0, 8)}`;
  const actorPage = await openGroupActorPage(browser, participant);
  await resetEventParticipant(seed.eventId, participant.id);
  await db()`
    update public.event
    set event_type = 'open', visibility = 'private', updated_at = now()
    where id = ${seed.eventId}::uuid
  `;
  try {
    await gotoReady(page, `/event/${seed.eventId}/participants`);
    await page.locator('[data-action-id="groups.invitations.open.members-dialog"]').click();
    const dialog = page.getByRole('dialog');
    const search = dialog.getByRole('textbox', { name: /^Search/i });
    await search.fill(participantHandle);
    const result = dialog.locator('[data-typeahead-result]').filter({ hasText: participantHandle });
    await expect(result).toHaveCount(1, { timeout: 30_000 });
    await result.click();
    await dialog.locator('[data-action-id="groups.invitations.dialog.submit"]').click();
    await expect
      .poll(async () => {
        const rows = await db()`
          select status from public.event_participant
          where event_id = ${seed.eventId}::uuid and user_id = ${participant.id}::uuid
        `;
        return rows[0]?.status ?? null;
      })
      .toBe('invited');

    // The invited participant's default event role includes events:view, so the
    // private route must already be discoverable before accepting the invite.
    await gotoReady(actorPage.page, `/event/${seed.eventId}`);
    const acceptInvitation = actorPage.page.getByRole('button', {
      name: /Accept Invitation|Einladung annehmen/i,
    });
    await expect(acceptInvitation).toBeVisible({ timeout: 30_000 });
    await acceptInvitation.click();
    await expect
      .poll(async () => {
        const rows = await db()`
          select status from public.event_participant
          where event_id = ${seed.eventId}::uuid and user_id = ${participant.id}::uuid
        `;
        return rows[0]?.status ?? null;
      })
      .toMatch(/^(active|confirmed)$/);
    await gotoReady(page, `/event/${seed.eventId}/participants`);
    const participantRow = page.locator('tr').filter({ hasText: `@${participantHandle}` });
    await expect(participantRow).toBeVisible({ timeout: 30_000 });
  } finally {
    await actorPage.close();
  }
});

test('keeps long participant role filters within the viewport @pr @mobile', async ({
  isMobile,
  page,
  seed,
}) => {
  await gotoReady(page, `/event/${seed.eventId}/participants`);
  const filters = page.locator('[data-slot="participation-role-filter"]');
  const role = filters.getByRole('button', { name: seed.eventRoleName, exact: true });
  await expect(role).toBeVisible({ timeout: 30_000 });
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      )
    )
    .toBeLessThanOrEqual(1);

  if (isMobile) await role.tap();
  else await role.press('Space');
  await expect(role).toHaveAttribute('aria-pressed', 'true');
  const allRoles = filters.getByRole('button', { name: 'All roles' });
  await allRoles.click();
  await expect(role).toHaveAttribute('aria-pressed', 'false');
  await expect(allRoles).toHaveAttribute('aria-pressed', 'true');
});

test('cancels the offline link dialog while the user suggestions are open @pr @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  const sql = db();
  const offlineId = governanceEntityId(e2eRun, 'cancel-offline-link');
  const name = `QA-Roster-${e2eRun.prefix}`;
  await sql`
    update public.event set attendance_mode = 'hybrid' where id = ${seed.eventId}::uuid;
    insert into public.event_offline_participant (
      id, event_id, source_type, first_name, last_name, attendance_status,
      participation_channel, created_at, updated_at
    ) values (
      ${offlineId}::uuid, ${seed.eventId}::uuid, 'event_extra', 'Offline', ${name},
      'listed', 'offline', now(), now()
    );
  `;

  await gotoReady(page, `/event/${seed.eventId}/participants`);
  const rosterEntry = page.getByRole('row').filter({ hasText: name });
  await rosterEntry.locator('[data-action-id="offline-roster.row.connection.open"]').click();
  const dialog = page.getByRole('dialog', { name: 'Connect active user' });
  await expect(dialog.locator('[data-typeahead-dropdown]')).toBeVisible();
  const cancel = dialog.getByRole('button', { name: 'Cancel' });
  if (isMobile) await cancel.tap();
  else await cancel.click();
  await expect(dialog).toBeHidden();
  await expect(rosterEntry).toBeVisible();
  const [entry] = await sql`
    select connected_user_id from public.event_offline_participant where id = ${offlineId}::uuid
  `;
  expect(entry?.connected_user_id).toBeNull();
});
