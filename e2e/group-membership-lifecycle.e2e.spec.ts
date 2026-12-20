import type { Locator } from '@playwright/test';
import { db } from './fixtures/db';
import { gotoReady, openGroupActorPage } from './fixtures/domains/groups';
import { expect, test } from './fixtures/test';

test('rejects a request and withdraws a group invitation with the correct feedback @nightly @mobile', async ({
  browser,
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(330_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const activate = (item: Locator) => (isMobile ? item.tap() : item.click());
  const applicant = e2eRun.actor('membership-lifecycle-applicant');
  const handle = `e2e-${applicant.id.slice(0, 8)}`;
  const other = await openGroupActorPage(
    browser,
    applicant,
    isMobile ? { hasTouch: true, isMobile: true, viewport: { width: 320, height: 740 } } : undefined
  );
  const sql = db();
  const group = `/group/${seed.groupId}`;
  const adminMemberships = `${group}/memberships`;
  const personalMemberships = `/user/${applicant.id}/memberships?tab=groups`;
  const membershipStatus = async () => {
    const [membership] = await sql`select status from public.group_membership
      where group_id=${seed.groupId} and user_id=${applicant.id}`;
    return membership?.status ?? null;
  };
  const latestNotification = async () => {
    const [notification] = await sql`select type,title,message from public.notification
      where recipient_id=${applicant.id} and related_group_id=${seed.groupId}
      order by created_at desc, id desc limit 1`;
    return notification ?? null;
  };
  const applicantRow = page.getByRole('row').filter({ hasText: handle });
  const membershipAction = other.page.locator('[data-action-id="groups.wiki.manage.membership"]');
  const userInvitation = other.page.getByRole('row').filter({ hasText: seed.groupName });
  const accept = userInvitation.locator('[data-action-id="users.invitation.accept"]');
  const adminToasts = page.locator('[data-sonner-toast]');

  try {
    await sql`update public.role set assignment_mode='assigned', default_invite_role=true
      where id=${seed.roleId}`;
    await gotoReady(other.page, group);
    await expect(membershipAction).toHaveAccessibleName('Request to Join', { timeout: 35_000 });
    await expect(membershipAction).toBeEnabled({ timeout: 35_000 });
    await activate(membershipAction);
    await expect.poll(membershipStatus, { timeout: 30_000 }).toBe('requested');
    await expect(membershipAction).toHaveAccessibleName('Request Pending', { timeout: 35_000 });

    await gotoReady(page, adminMemberships);
    const reject = applicantRow.locator('[data-action-id="groups.requests.reject.membership"]');
    await expect(reject).toBeVisible({ timeout: 35_000 });
    await activate(reject);
    await expect
      .soft(adminToasts.filter({ hasText: 'Membership request rejected' }))
      .toBeVisible({ timeout: 35_000 });
    await expect
      .soft(adminToasts.filter({ hasText: 'Left group' }))
      .toHaveCount(0, { timeout: 750 });
    await expect.poll(membershipStatus, { timeout: 35_000 }).toBeNull();
    await expect.poll(latestNotification, { timeout: 30_000 }).toMatchObject({
      type: 'membership_rejected',
    });
    await expect(reject).toHaveCount(0);
    await gotoReady(other.page, group);
    await expect(membershipAction).toHaveAccessibleName('Request to Join', { timeout: 35_000 });

    const inviteOpen = page.locator('[data-action-id="groups.invitations.open.members-dialog"]');
    await activate(inviteOpen);
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('textbox', { name: /^Search/i }).fill(handle);
    const result = dialog.locator(`[data-typeahead-entity-id="${applicant.id}"]:visible`);
    await expect(result).toHaveCount(1, { timeout: 30_000 });
    if (isMobile) await result.tap();
    else await result.click();
    const inviteSubmit = dialog.locator('[data-action-id="groups.invitations.dialog.submit"]');
    await expect(inviteSubmit).toBeEnabled();
    await activate(inviteSubmit);
    await expect.poll(membershipStatus, { timeout: 35_000 }).toBe('invited');
    await expect.poll(latestNotification, { timeout: 30_000 }).toMatchObject({
      type: 'membership_invite',
    });
    await gotoReady(other.page, personalMemberships);
    await expect(accept).toBeVisible({ timeout: 35_000 });

    const withdraw = applicantRow.locator('[data-action-id="groups.invitations.withdraw.pending"]');
    await expect(withdraw).toBeVisible({ timeout: 35_000 });
    await activate(withdraw);
    await expect
      .soft(adminToasts.filter({ hasText: 'Group invitation withdrawn' }))
      .toBeVisible({ timeout: 35_000 });
    await expect.poll(membershipStatus, { timeout: 35_000 }).toBeNull();
    await expect.poll(latestNotification, { timeout: 30_000 }).toMatchObject({
      type: 'group_invitation_withdrawn',
      title: 'Group invitation withdrawn',
    });
    await expect(accept).toHaveCount(0, { timeout: 35_000 });
    await gotoReady(other.page, personalMemberships);
    await expect(accept).toHaveCount(0);
    await gotoReady(page, adminMemberships);
    await expect(withdraw).toHaveCount(0);
  } finally {
    await other.close();
  }
});
