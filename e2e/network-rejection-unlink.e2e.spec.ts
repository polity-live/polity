import type { Locator } from '@playwright/test';
import { expect, test } from './fixtures/test';
import { db, rejectFixtureWrites } from './fixtures/db';
import {
  gotoReady,
  groupActors,
  openGroupActorPage,
  seedActiveMembership,
} from './fixtures/domains/groups';

test('rejects a link request, reconnects, and unlinks the active relationship @pr @mobile', async ({
  browser,
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(240_000);
  const narrowViewport = { width: 320, height: 740 };
  if (isMobile) await page.setViewportSize(narrowViewport);
  const activate = (item: Locator) => (isMobile ? item.tap() : item.click());
  const approver = e2eRun.actor(groupActors.admin);
  const approverPage = await openGroupActorPage(
    browser,
    approver,
    isMobile ? { viewport: narrowViewport, isMobile: true, hasTouch: true } : undefined
  );
  const membershipId = await seedActiveMembership(
    e2eRun.prefix,
    seed.linkedGroupId,
    approver.id,
    'admin'
  );
  e2eRun.registerEntityId(membershipId);
  await db()`
    update public."group" set owner_id = ${approver.id}::uuid where id = ${seed.linkedGroupId}::uuid;
    delete from public.group_membership
    where group_id = ${seed.linkedGroupId}::uuid and user_id = ${seed.userId}::uuid;
  `;

  const propose = async () => {
    await gotoReady(page, `/group/${seed.groupId}/network?tab=manage-network`);
    await activate(page.locator('[data-action-id="network.link-group.open"]'));
    const dialog = page.getByRole('dialog');
    const search = dialog.locator('[data-tutorial-anchor="network-group-search"] input');
    await search.fill(seed.linkedGroupName);
    const target = dialog
      .locator('[data-typeahead-result]')
      .filter({ hasText: seed.linkedGroupName });
    await expect(target).toHaveCount(1, { timeout: 30_000 });
    await activate(target);
    const submit = dialog.locator('[data-action-id="network.link-group.submit"]');
    await expect(submit).toBeEnabled({ timeout: 30_000 });
    await activate(submit);
  };

  const confirmDelete = async () => {
    const confirmation = approverPage.page.getByRole('alertdialog');
    await expect(confirmation).toBeVisible();
    await activate(confirmation.getByRole('button', { name: /delete/i }));
  };

  const sql = db();
  const requests = () => sql<{ id: string; status: string }[]>`
    select id, status from public.group_connection_request
    where group_a_id = least(${seed.groupId}::uuid, ${seed.linkedGroupId}::uuid)
      and group_b_id = greatest(${seed.groupId}::uuid, ${seed.linkedGroupId}::uuid)
    order by created_at desc limit 1
  `;
  const deletedNotice = approverPage.page
    .locator('[data-sonner-toast]')
    .getByText('Relationships deleted', { exact: true });

  try {
    await gotoReady(approverPage.page, `/group/${seed.linkedGroupId}/network?tab=manage-network`);
    await propose();
    const requestRow = approverPage.page.locator('tr').filter({ hasText: seed.groupName });
    await expect(
      requestRow.locator('[data-action-id="network.relationship.delete.open"]')
    ).toBeVisible({ timeout: 45_000 });
    let requestId: string | undefined;
    await expect
      .poll(async () => {
        const [request] = await requests();
        requestId = request?.id;
        return requestId;
      })
      .toBeTruthy();
    if (!requestId) throw new Error('The pending fixture request was not saved');

    const feedback = await approverPage.page.evaluateHandle(() => {
      let showedSuccess = false;
      const observer = new MutationObserver(() => {
        showedSuccess ||=
          document.querySelector('[data-sonner-toast][data-type="success"]') !== null;
      });
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['data-type'],
      });
      return { showedSuccess: () => showedSuccess, stop: () => observer.disconnect() };
    });
    try {
      const removeRejection = await rejectFixtureWrites('group_connection_request', requestId, [
        { column: 'id', value: requestId },
        { column: 'status', value: 'rejected' },
      ]);
      try {
        await activate(requestRow.locator('[data-action-id="network.relationship.delete.open"]'));
        await confirmDelete();
        const errorNotice = approverPage.page
          .locator('[data-sonner-toast]')
          .getByText('Error saving relationships.', { exact: true });
        await expect(errorNotice).toBeVisible({ timeout: 30_000 });
        expect
          .soft(
            await feedback.evaluate(state => state.showedSuccess()),
            'A refused rejection must never be reported as saved'
          )
          .toBe(false);
        await expect(requestRow).toBeVisible();
        expect((await requests())[0]?.status).toBe('pending');
      } finally {
        await removeRejection();
      }
    } finally {
      await feedback.evaluate(state => state.stop());
      await feedback.dispose();
    }
    await activate(requestRow.locator('[data-action-id="network.relationship.delete.open"]'));
    await confirmDelete();
    // A pending request has no active connection yet. Verify the rejection itself
    // has reached PostgreSQL before submitting the replacement request.
    await expect
      .poll(async () => (await requests())[0]?.status ?? null, { timeout: 30_000 })
      .toBe('rejected');
    await expect(deletedNotice).toBeVisible();
    await expect
      .poll(async () => {
        const rows = await db()`
          select count(*)::int as count from public.group_connection
          where group_a_id = least(${seed.groupId}::uuid, ${seed.linkedGroupId}::uuid)
            and group_b_id = greatest(${seed.groupId}::uuid, ${seed.linkedGroupId}::uuid)
        `;
        return rows[0]?.count ?? 0;
      })
      .toBe(0);

    await propose();
    await approverPage.page.reload({ waitUntil: 'domcontentloaded' });
    const approve = requestRow.locator('[data-action-id="network.relationship.request.approve"]');
    await expect(approve).toBeVisible({ timeout: 45_000 });
    await activate(approve);
    await expect
      .poll(
        async () => {
          const rows = await db()`
            select status from public.group_connection
            where group_a_id = least(${seed.groupId}::uuid, ${seed.linkedGroupId}::uuid)
              and group_b_id = greatest(${seed.groupId}::uuid, ${seed.linkedGroupId}::uuid)
          `;
          return rows[0]?.status ?? null;
        },
        { timeout: 30_000 }
      )
      .toBe('active');

    await approverPage.page.reload({ waitUntil: 'domcontentloaded' });
    const activeRow = approverPage.page.locator('tr').filter({ hasText: seed.groupName });
    const deleteActive = activeRow.locator(
      '[data-action-id="network.relationship.active.delete.open"]'
    );
    await activate(deleteActive);
    const confirmation = approverPage.page.getByRole('alertdialog');
    await expect(confirmation).toBeVisible();
    if (isMobile) {
      await confirmation.getByRole('button', { name: 'Cancel' }).tap();
      await expect(confirmation).toBeHidden();
      await deleteActive.tap();
    } else {
      await approverPage.page.keyboard.press('Escape');
      await expect(confirmation).toBeHidden();
      await expect(deleteActive).toBeFocused();
      await deleteActive.press('Enter');
    }
    await confirmDelete();
    await expect
      .poll(
        async () => {
          const rows = await db()`
            select count(*)::int as count from public.group_connection
            where group_a_id = least(${seed.groupId}::uuid, ${seed.linkedGroupId}::uuid)
              and group_b_id = greatest(${seed.groupId}::uuid, ${seed.linkedGroupId}::uuid)
          `;
          return rows[0]?.count ?? 0;
        },
        {
          timeout: 30_000,
          message: 'The unlink mutation must be persisted before the actors leave the page',
        }
      )
      .toBe(0);

    await gotoReady(approverPage.page, `/group/${seed.linkedGroupId}/network?tab=manage-network`);
    await expect(deleteActive).toHaveCount(0);
  } finally {
    await approverPage.close();
  }
});
