import { db } from './fixtures/db';
import { gotoReady, openGroupActorPage } from './fixtures/domains/groups';
import { governanceEntityId } from './fixtures/domains/governance';
import { waitForAppReady } from './fixtures/readiness';
import { expect, test } from './fixtures/test';

test('invites a guest, revokes access and lets the former guest request membership @pr @mobile', async ({
  browser,
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(300_000);
  const sql = db();
  const guest = e2eRun.actor('group-guest');
  const guestHandle = `e2e-${guest.id.slice(0, 8)}`;
  const guestRoleName = 'Workshop Guest';
  const guestRoleId = governanceEntityId(e2eRun, 'group-guest-role');
  await sql`
    insert into public.role (id, name, scope, group_id, assignee_kind, assignment_mode, created_at)
    values (${guestRoleId}::uuid, ${guestRoleName}, 'group', ${seed.groupId}::uuid, 'guest',
      'assigned', now())
  `;

  const actor = await openGroupActorPage(browser, guest);
  const groupPath = `/group/${seed.groupId}`;
  const readGuestAccess = async () => {
    const [row] = await sql`
      select access.status, role.role_id
      from public.group_guest_access access
      join public.group_guest_role role on role.group_guest_access_id = access.id
      where access.group_id = ${seed.groupId}::uuid and access.user_id = ${guest.id}::uuid
    `;
    return row;
  };
  const readMembershipStatus = async () => {
    const [row] = await sql`
      select status from public.group_membership
      where group_id = ${seed.groupId}::uuid and user_id = ${guest.id}::uuid
    `;
    return row?.status ?? null;
  };

  try {
    if (isMobile) await actor.page.setViewportSize({ width: 390, height: 844 });
    await gotoReady(page, `${groupPath}/memberships`);
    const guestsTab = page.getByRole('tab', { name: 'Guests', exact: true });
    await guestsTab.click();
    await page.getByRole('button', { name: 'Invite Guest', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Invite Guests' });
    await dialog.getByRole('textbox', { name: /^Search/i }).fill(guestHandle);
    await dialog.locator('[data-typeahead-result]').filter({ hasText: guestHandle }).click({
      timeout: 30_000,
    });
    await dialog.getByRole('checkbox', { name: guestRoleName }).check();
    await dialog.locator('[data-action-id="groups.invitations.dialog.submit"]').click();
    await expect
      .poll(readGuestAccess, { timeout: 45_000 })
      .toEqual({ status: 'invited', role_id: guestRoleId });

    await gotoReady(actor.page, groupPath);
    const membership = actor.page.locator('[data-action-id="groups.wiki.manage.membership"]');
    await expect(membership).toHaveAccessibleName(/accept.*invitation/i, { timeout: 30_000 });
    await membership.click();
    await expect
      .poll(readGuestAccess, { timeout: 45_000 })
      .toEqual({ status: 'active', role_id: guestRoleId });
    expect(await readMembershipStatus()).toBeNull();

    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(page);
    await guestsTab.click();
    const guestRow = page.getByRole('row').filter({ hasText: guestRoleName });
    await expect(guestRow.getByText('Active', { exact: true })).toBeVisible({ timeout: 30_000 });
    await guestRow.getByRole('button', { name: 'Revoke', exact: true }).click();
    await expect
      .poll(async () => (await readGuestAccess())?.status, { timeout: 45_000 })
      .toBe('revoked');
    await expect(guestRow).toHaveCount(0, { timeout: 30_000 });

    await actor.page.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(actor.page);
    await expect(membership).toHaveAccessibleName('Request to Join', { timeout: 30_000 });
    await expect(membership).toBeEnabled({ timeout: 15_000 });
    await membership.click();
    await expect.poll(readMembershipStatus, { timeout: 30_000 }).toBe('requested');
  } finally {
    await actor.close();
  }
});
