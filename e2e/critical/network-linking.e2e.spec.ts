import { ALPHA_WARNING_SESSION_KEY } from '@/features/shared/constants';

import { expect, test } from '../fixtures/test';
import { ensureE2EAuthUser } from '../fixtures/auth';
import { db, e2eBaseUrl } from '../fixtures/db';
import { openGroupActorPage, seedActiveMembership } from '../fixtures/domains/groups';
import { waitForAppReady } from '../fixtures/readiness';
import { deterministicE2EUuid } from '../fixtures/run';

test('opens all workflows from a focused workflow deep link @pr @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(150_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const sql = db();
  const workflows = ['Focused workflow', 'Other workflow'];
  const workflowIds = await Promise.all(
    workflows.map(async name => {
      const id = deterministicE2EUuid(`${e2eRun.prefix}:${name}`);
      e2eRun.registerEntityId(id);
      await sql`
        insert into public.group_workflow (id, group_id, start_group_id, name, status, created_by_id)
        values (${id}::uuid, ${seed.groupId}::uuid, ${seed.groupId}::uuid, ${name}, 'active', ${seed.userId}::uuid)
        on conflict (id) do nothing
      `;
      await sql`
        insert into public.group_workflow_approval (workflow_id, group_id, requested_by_group_id, status)
        values (${id}::uuid, ${seed.groupId}::uuid, ${seed.groupId}::uuid, 'accepted')
        on conflict (workflow_id, group_id) do nothing
      `;
      return id;
    })
  );

  const listPath = `/group/${seed.groupId}/network?tab=manage-workflows`;
  await page.goto(`${listPath}&workflowId=${workflowIds[0]}`);
  await waitForAppReady(page);
  const showAll = page.locator('[data-action-id="groups.network.workflows.show-all"]');
  await expect(showAll).toHaveAttribute('href', listPath);
  await expect(page.getByText(workflows[0]!, { exact: true })).toBeVisible({ timeout: 35_000 });
  await expect(page.getByText(workflows[1]!, { exact: true })).toBeHidden();
  if (isMobile) await showAll.tap();
  else await showAll.press('Enter');
  await expect(page).toHaveURL(url => url.search === '?tab=manage-workflows');
  await expect(page.getByText(workflows[1]!, { exact: true })).toBeVisible({ timeout: 35_000 });

  await sql`delete from public.group_workflow where id = ${workflowIds[0]}::uuid`;
  await page.goto(`${listPath}&workflowId=${workflowIds[0]}`);
  await waitForAppReady(page);
  await expect(page.getByText('This workflow is unavailable.', { exact: true })).toBeVisible({
    timeout: 35_000,
  });
  await expect(page.getByText(workflows[1]!, { exact: true })).toBeHidden();
  await expect(showAll).toHaveAttribute('href', listPath);
  if (isMobile) await showAll.tap();
  else await showAll.press('Enter');
  await expect(page).toHaveURL(url => url.search === '?tab=manage-workflows');
  await expect(page.getByText(workflows[1]!, { exact: true })).toBeVisible({ timeout: 35_000 });

  await page.goto(`/group/${seed.groupId}/network?workflowId=invalid-id`);
  await expect(page.getByText('This workflow is unavailable.', { exact: true })).toBeVisible({
    timeout: 25_000,
  });
  await expect(page.getByText(workflows[1]!, { exact: true })).toBeHidden();
  await expect(showAll).toHaveAttribute('href', listPath);
});

test('links two groups after realtime approval by a second administrator @pr @critical @mobile', async ({
  browser,
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  const narrowViewport = { width: 320, height: 740 };
  if (isMobile) await page.setViewportSize(narrowViewport);
  const sql = db();
  const approverMembershipId = deterministicE2EUuid(`${e2eRun.prefix}:network-approver-membership`);
  const approver = e2eRun.actor('network-approver');
  e2eRun.registerEntityId(approverMembershipId);
  await ensureE2EAuthUser(approver);

  // Give each actor authority over exactly one endpoint and remove overlapping memberships.
  await sql`
    update public."group"
    set owner_id = ${approver.id}::uuid
    where id = ${seed.linkedGroupId}::uuid;

    insert into public.group_membership (
      id, group_id, user_id, status, visibility, source, origin_kind,
      is_auto_managed, created_at
    ) values (
      ${approverMembershipId}::uuid, ${seed.linkedGroupId}::uuid, ${approver.id}::uuid,
      'admin', 'public', 'direct', 'direct', false, now()
    )
    on conflict (user_id, group_id) do update
    set status = excluded.status,
        visibility = excluded.visibility,
        source = excluded.source,
        origin_kind = excluded.origin_kind,
        is_auto_managed = excluded.is_auto_managed;

    delete from public.group_membership
    where (group_id = ${seed.linkedGroupId}::uuid and user_id = ${seed.userId}::uuid)
       or (group_id = ${seed.groupId}::uuid and user_id = ${approver.id}::uuid);
  `;

  const approverContext = await browser.newContext({
    baseURL: e2eBaseUrl(),
    ...(isMobile ? { viewport: narrowViewport, isMobile: true, hasTouch: true } : {}),
  });
  await approverContext.addInitScript(alphaWarningSessionKey => {
    window.sessionStorage.setItem(alphaWarningSessionKey, 'true');
  }, ALPHA_WARNING_SESSION_KEY);
  const approverPage = await approverContext.newPage();
  try {
    await approverPage.goto('/auth/sign-in', { waitUntil: 'domcontentloaded' });
    await expect(approverPage.getByTestId('app-hydration')).toHaveAttribute(
      'data-state',
      'hydrated'
    );
    await approverPage.locator('#email').fill(approver.email);
    await approverPage.locator('#password').fill(approver.password);
    await approverPage.locator('form').evaluate(form => (form as HTMLFormElement).requestSubmit());
    await expect
      .poll(() => new URL(approverPage.url()).pathname, { timeout: 90_000 })
      .toBe('/home');

    await approverPage.goto(`/group/${seed.linkedGroupId}/network?tab=manage-network`);
    await waitForAppReady(approverPage);

    await page.goto(`/group/${seed.groupId}/network?tab=manage-network`);
    await waitForAppReady(page);
    await page.locator('[data-action-id="network.link-group.open"]').click();

    const linkDialog = page.getByRole('dialog');
    const groupSearch = linkDialog.locator('[data-tutorial-anchor="network-group-search"] input');
    await expect(groupSearch).toBeVisible();
    await groupSearch.fill(seed.linkedGroupName);
    const targetGroup = linkDialog
      .locator('[data-typeahead-result]')
      .filter({ hasText: seed.linkedGroupName });
    await expect(targetGroup).toHaveCount(1, { timeout: 30_000 });
    await targetGroup.click();

    const submit = linkDialog.locator('[data-action-id="network.link-group.submit"]');
    await expect(submit).toBeEnabled({ timeout: 30_000 });
    await submit.click();

    const approve = approverPage.locator('[data-action-id="network.relationship.request.approve"]');
    await expect(approve).toBeVisible({ timeout: 45_000 });
    if (isMobile) await approve.tap();
    else await approve.press('Enter');

    await expect
      .poll(
        async () => {
          const rows = await sql`
            select status
            from public.group_connection
            where group_a_id = least(${seed.groupId}::uuid, ${seed.linkedGroupId}::uuid)
              and group_b_id = greatest(${seed.groupId}::uuid, ${seed.linkedGroupId}::uuid)
          `;
          return rows[0]?.status ?? null;
        },
        {
          timeout: 30_000,
          message: 'The approval mutation must reach PostgreSQL before reloading the network',
        }
      )
      .toBe('active');

    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(page);
    await page.locator('[data-action-id="network.tab.current.select"]').click();
    await expect(
      page.locator('.react-flow__node').filter({ hasText: seed.linkedGroupName })
    ).toBeVisible({ timeout: 30_000 });
  } finally {
    await approverContext.close();
  }
});

test('activates a shared workflow from its link as the second administrator @pr @mobile', async ({
  browser,
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(240_000);
  const narrowViewport = { width: 320, height: 740 };
  if (isMobile) await page.setViewportSize(narrowViewport);
  const sql = db();
  const approver = e2eRun.actor('workflow-approver');
  await ensureE2EAuthUser(approver);
  const membershipId = await seedActiveMembership(
    e2eRun.prefix,
    seed.linkedGroupId,
    approver.id,
    'admin'
  );
  e2eRun.registerEntityId(membershipId);

  const workflowId = deterministicE2EUuid(`${e2eRun.prefix}:shared-workflow`);
  const workflowName = 'Joint review workflow';
  e2eRun.registerEntityId(workflowId);
  await sql`
    update public."group" set owner_id = ${approver.id} where id = ${seed.linkedGroupId};
    delete from public.group_membership
    where group_id = ${seed.linkedGroupId} and user_id = ${seed.userId};

    insert into public.group_workflow (id, group_id, start_group_id, name, status, created_by_id)
    values (${workflowId}, ${seed.groupId}, ${seed.linkedGroupId}, ${workflowName}, 'pending_approval', ${seed.userId});

    insert into public.group_workflow_approval (workflow_id, group_id, requested_by_group_id, status)
    values (${workflowId}, ${seed.groupId}, ${seed.groupId}, 'accepted'),
           (${workflowId}, ${seed.linkedGroupId}, ${seed.groupId}, 'pending');
  `;

  const workflowPath = (groupId: string) =>
    `/group/${groupId}/network?tab=manage-workflows&workflowId=${workflowId}`;
  const approvalAction = '[data-action-id="network.workflow.approval.accept"]';
  const approverBrowser = await openGroupActorPage(
    browser,
    approver,
    isMobile ? { viewport: narrowViewport, isMobile: true, hasTouch: true } : undefined
  );
  try {
    await page.goto(workflowPath(seed.groupId));
    await expect(page.getByText(workflowName, { exact: true })).toBeVisible({ timeout: 35_000 });
    await expect(page.locator(approvalAction)).toHaveCount(0);

    const approverPage = approverBrowser.page;
    await approverPage.goto(workflowPath(seed.linkedGroupId));
    const workflowApproval = approverPage.locator(approvalAction);
    await expect(workflowApproval).toBeVisible({ timeout: 35_000 });
    if (isMobile) await workflowApproval.tap();
    else await workflowApproval.press('Enter');

    await expect
      .poll(
        async () => {
          const [saved] = await sql`
          select workflow.status, approval.status as approval_status
          from public.group_workflow workflow
          join public.group_workflow_approval approval on approval.workflow_id = workflow.id
          where workflow.id = ${workflowId} and approval.group_id = ${seed.linkedGroupId}
        `;
          return saved;
        },
        { timeout: 35_000 }
      )
      .toMatchObject({ status: 'active', approval_status: 'accepted' });

    const activeStatus = (workflowPage: typeof page) =>
      workflowPage
        .getByRole('row')
        .filter({ hasText: workflowName })
        .getByText('active', { exact: true });
    await expect(activeStatus(page)).toBeVisible({ timeout: 30_000 });
    await approverPage.reload({ waitUntil: 'domcontentloaded' });
    await expect(activeStatus(approverPage)).toBeVisible({ timeout: 30_000 });
    await expect(workflowApproval).toHaveCount(0);
  } finally {
    await approverBrowser.close();
  }
});
