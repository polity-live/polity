import type { Locator, Page } from '@playwright/test';
import { db } from './fixtures/db';
import { gotoReady, openGroupActorPage, seedActiveMembership } from './fixtures/domains/groups';
import { expect, test } from './fixtures/test';

async function inviteMember(
  page: Page,
  userId: string,
  activate: (item: Locator) => Promise<void>
) {
  await activate(page.locator('[data-action-id="groups.invitations.open.members-dialog"]'));
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: /^Search/i }).fill(`e2e-${userId.slice(0, 8)}`);
  const result = dialog.locator(`[data-typeahead-entity-id="${userId}"]:visible`);
  await expect(result).toHaveCount(1, { timeout: 30_000 });
  await activate(result);
  const submit = dialog.locator('[data-action-id="groups.invitations.dialog.submit"]');
  await expect(submit).toBeEnabled();
  await activate(submit);
}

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

    await inviteMember(page, applicant.id, activate);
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

test('withdraws a join request, declines a group invitation and accepts a renewed invitation @nightly @mobile', async ({
  browser,
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(300_000);
  const viewport = { width: 320, height: 740 };
  if (isMobile) await page.setViewportSize(viewport);
  const activate = (item: Locator) => (isMobile ? item.tap() : item.click());
  const applicant = e2eRun.actor('membership-invitation-recipient');
  const other = await openGroupActorPage(
    browser,
    applicant,
    isMobile ? { hasTouch: true, isMobile: true, viewport } : undefined
  );
  const group = `/group/${seed.groupId}`;
  const memberships = `/user/${applicant.id}/memberships?tab=groups`;
  const row = other.page.getByRole('row').filter({ hasText: seed.groupName });
  const accept = row.locator('[data-action-id="users.invitation.accept"]');
  const decline = row.locator('[data-action-id="users.invitation.decline"]');
  const withdraw = row.locator('[data-action-id="users.membership.withdraw.open"]');
  const feedback = other.page.locator('[data-sonner-toast]');
  const sql = db();
  const membershipStatus = async () => {
    const [membership] = await sql`select status from public.group_membership
      where group_id=${seed.groupId} and user_id=${applicant.id}`;
    return membership?.status ?? null;
  };
  const notificationTypes = async () => {
    const notifications = await sql`select type from public.notification
      where recipient_group_id=${seed.groupId} and related_user_id=${applicant.id}`;
    return notifications.map(notification => notification.type);
  };

  try {
    await sql`update public.role set assignment_mode='assigned', default_invite_role=true
      where id=${seed.roleId}`;
    await gotoReady(other.page, group);
    const request = other.page.locator('[data-action-id="groups.wiki.manage.membership"]');
    await expect(request).toHaveAccessibleName('Request to Join', { timeout: 35_000 });
    await activate(request);
    await expect.poll(membershipStatus, { timeout: 35_000 }).toBe('requested');

    await gotoReady(other.page, memberships);
    await expect(withdraw).toBeVisible({ timeout: 35_000 });
    await activate(withdraw);
    const confirmWithdraw = other.page.getByRole('alertdialog').getByRole('button', {
      name: 'Withdraw request',
      exact: true,
    });
    await activate(confirmWithdraw);
    await expect(feedback.filter({ hasText: 'Membership request withdrawn' })).toBeVisible({
      timeout: 35_000,
    });
    await expect(feedback.filter({ hasText: 'Left group' })).toHaveCount(0);
    await expect.poll(membershipStatus, { timeout: 35_000 }).toBeNull();
    await expect.poll(notificationTypes, { timeout: 35_000 }).toContain('group_request_withdrawn');
    await expect(withdraw).toHaveCount(0);

    await gotoReady(page, `${group}/memberships`);
    await inviteMember(page, applicant.id, activate);
    await expect.poll(membershipStatus, { timeout: 35_000 }).toBe('invited');
    await expect(decline).toBeVisible({ timeout: 35_000 });
    await activate(decline);
    await expect(feedback.filter({ hasText: 'Group invitation declined' })).toBeVisible({
      timeout: 35_000,
    });
    await expect(feedback.filter({ hasText: 'Left group' })).toHaveCount(0);
    await expect.poll(membershipStatus, { timeout: 35_000 }).toBeNull();
    await expect
      .poll(notificationTypes, { timeout: 35_000 })
      .toContain('group_invitation_declined');
    await gotoReady(other.page, memberships);
    await expect(accept).toHaveCount(0);

    await inviteMember(page, applicant.id, activate);
    await expect.poll(membershipStatus, { timeout: 35_000 }).toBe('invited');
    await expect(accept).toBeEnabled({ timeout: 35_000 });
    await activate(accept);
    await expect.poll(membershipStatus, { timeout: 35_000 }).toBe('active');
    await expect
      .poll(notificationTypes, { timeout: 35_000 })
      .toContain('group_invitation_accepted');
    await gotoReady(other.page, memberships);
    await expect(row.locator('[data-action-id="users.membership.leave.open"]')).toBeVisible({
      timeout: 35_000,
    });
    await expect(accept).toHaveCount(0);
  } finally {
    await other.close();
  }
});

test('removing an active member closes access to a private group before and after reload @pr @mobile', async ({
  browser,
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(180_000);
  const sql = db();
  const member = e2eRun.actor('removed-group-member');
  const handle = 'e2e-' + member.id.slice(0, 8);
  const actor = await openGroupActorPage(
    browser,
    member,
    isMobile ? { hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } } : undefined
  );
  const groupPath = `/group/${seed.groupId}`;
  try {
    await sql`update public."group" set visibility = 'private' where id = ${seed.groupId}::uuid`;
    const assertUnavailable = () =>
      expect(
        actor.page
          .getByRole('heading', { name: /group not found|this page is private/i })
          .or(actor.page.locator('[data-action-id="auth.access-denied.history.back"]'))
      ).toBeVisible({ timeout: 30_000 });

    await gotoReady(actor.page, groupPath);
    await assertUnavailable();
    const membership = await seedActiveMembership(e2eRun.prefix, seed.groupId, member.id);
    await gotoReady(actor.page, groupPath);
    const groupTitle = actor.page.getByRole('heading', { name: seed.groupName, exact: true });
    await expect(groupTitle).toBeVisible({ timeout: 30_000 });

    await gotoReady(page, `${groupPath}/memberships`);
    const row = page.getByRole('row').filter({ hasText: handle });
    await row.locator('[data-action-id="groups.members.active.remove"]').click();
    await expect
      .poll(
        async () =>
          Array.from(
            await sql`select id from public.group_membership
        where id = ${membership}::uuid`
          ),
        { timeout: 30_000 }
      )
      .toEqual([]);
    await expect(row).toHaveCount(0);
    await assertUnavailable();
    await expect(groupTitle).toHaveCount(0);
    await gotoReady(actor.page, groupPath);
    await assertUnavailable();
  } finally {
    await actor.close();
  }
});
