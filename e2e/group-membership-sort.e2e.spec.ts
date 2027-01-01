import { db } from './fixtures/db';
import { gotoReady, seedActiveMembership } from './fixtures/domains/groups';
import { deterministicE2EUuid } from './fixtures/run';
import { expect, test } from './fixtures/test';

test('sorts and filters active group members by the displayed name and role @pr', async ({
  e2eRun,
  page,
  seed,
}) => {
  const sql = db();
  await seedActiveMembership(e2eRun.prefix, seed.groupId, seed.extraUserId);
  const ownerRoleLink = deterministicE2EUuid(`${e2eRun.prefix}:owner-group-role`);
  await sql`
    update public."user"
    set first_name = 'Alpha', last_name = 'Organizer', updated_at = now()
    where id = ${seed.userId}::uuid;
    update public."user"
    set first_name = 'Zeta', last_name = 'Member', updated_at = now()
    where id = ${seed.extraUserId}::uuid;
    update public.role set name = 'Zulu Organizer'
    where id = ${seed.roleId}::uuid and group_id = ${seed.groupId}::uuid;
    insert into public.group_membership_role (id, group_membership_id, role_id, created_at)
    select ${ownerRoleLink}::uuid, membership.id, ${seed.roleId}::uuid, now()
    from public.group_membership membership
    where membership.user_id = ${seed.userId}::uuid and membership.group_id = ${seed.groupId}::uuid
    on conflict (group_membership_id, role_id) do nothing;
  `;

  await gotoReady(page, `/group/${seed.groupId}/memberships?tab=membershipsByUser`);
  const sortByUser = page.locator('[data-action-id="groups.members.active.sort-user"]');
  const sortByRole = page.locator('[data-action-id="groups.members.active.sort-role"]');
  const membersTable = page.getByRole('table').filter({ has: sortByUser });
  const rows = membersTable.locator('tbody tr');
  const expectMembers = (names: string[]) =>
    expect(rows).toHaveText(
      names.map(name => new RegExp(name)),
      { timeout: 15_000 }
    );

  await expectMembers(['Alpha Organizer', 'Zeta Member']);
  await sortByUser.press('Enter');
  await expectMembers(['Zeta Member', 'Alpha Organizer']);
  await sortByUser.click();
  await expectMembers(['Alpha Organizer', 'Zeta Member']);
  await sortByRole.click();
  await expectMembers(['Zeta Member', 'Alpha Organizer']);
  await sortByRole.press('Enter');
  await expectMembers(['Alpha Organizer', 'Zeta Member']);

  const search = page.getByRole('textbox', { name: 'Search members by name, role, or status...' });
  await search.fill('Zeta Member');
  await expectMembers(['Zeta Member']);
  await search.fill('No fixture with this name');
  await expect(membersTable.getByText('No active members found', { exact: true })).toBeVisible();
  await search.clear();
  await expectMembers(['Alpha Organizer', 'Zeta Member']);
  await page.getByRole('button', { name: 'E2E Group Viewer', exact: true }).press('Enter');
  await expectMembers(['Zeta Member']);
  await page.getByRole('button', { name: 'All roles', exact: true }).click();
  await expectMembers(['Alpha Organizer', 'Zeta Member']);

  await page.setViewportSize({ width: 320, height: 740 });
  const memberList = page.getByRole('region', { name: /^Active Members$/i });
  await expect(memberList).toHaveAttribute('tabindex', '0');
  await sortByUser.focus();
  await page.keyboard.press('Shift+Tab');
  await expect(memberList).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => memberList.evaluate(element => element.scrollLeft)).toBeGreaterThan(0);
  await expect(page).toHaveURL(/\/memberships\?tab=membershipsByUser$/);
});
