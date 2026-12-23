import { test, expect } from '../fixtures/test';
import { db } from '../fixtures/db';
import { waitForAppReady } from '../fixtures/readiness';
import { deterministicE2EUuid } from '../fixtures/run';
import { fillMinimalTodo, gotoTodo, layouts } from './helpers';
import { submitSmokeAndExpectCreated } from './smoke-expectations';

async function advanceCarousel(createFlowPage: Parameters<typeof gotoTodo>[0], count: number) {
  const next = createFlowPage.page.locator('[data-create-action="next-step"]:visible');
  for (let index = 0; index < count; index += 1) {
    await next.click();
  }
}

test.describe('create/todo', () => {
  test('assigns and unassigns a group todo from the list @pr @mobile', async ({
    e2eRun,
    isMobile,
    page,
    seed,
  }) => {
    test.setTimeout(240_000);
    if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
    const sql = db();
    const todoId = deterministicE2EUuid(`${e2eRun.prefix}:assignable-todo`);
    e2eRun.registerEntityId(todoId);
    const title = `${e2eRun.prefix} Assignable Todo`;
    const [member] = await sql`
      select first_name, last_name from public."user" where id = ${seed.extraUserId}::uuid
    `;
    const assigneeName = `${member.first_name} ${member.last_name}`;
    await sql`
      insert into public.todo (id, title, status, creator_id, group_id)
      values (${todoId}::uuid, ${title}, 'pending', ${seed.userId}::uuid, ${seed.groupId}::uuid)
    `;

    const assignmentCount = async () => {
      const [row] = await sql`
        select count(*)::integer as count from public.todo_assignment
        where todo_id = ${todoId}::uuid and user_id = ${seed.extraUserId}::uuid
      `;
      return row.count;
    };
    const row = page.locator('[data-workspace-row]').filter({ hasText: title });
    const assign = row.locator('[data-action-id="todos.compact.assignee.open"]');
    const picker = page.locator('[data-slot="popover-content"]').filter({
      has: page.getByPlaceholder('Search users by name or handle...'),
    });
    const search = picker.getByPlaceholder('Search users by name or handle...');
    const remove = picker.getByRole('button', { name: `Remove ${assigneeName}`, exact: true });

    await page.goto('/todos');
    await waitForAppReady(page);
    await page.locator('[data-action-id="todos.header.view.list"]').click();
    await assign.click({ timeout: 30_000 });
    await expect(picker).toBeInViewport({ ratio: 0.99 });
    await search.fill(assigneeName);
    await page
      .locator(`[data-typeahead-result][data-typeahead-entity-id="${seed.extraUserId}"]`)
      .click();
    await expect.poll(assignmentCount, { timeout: 30_000 }).toBe(1);
    await expect(remove).toBeVisible();

    await page.reload();
    await waitForAppReady(page);
    await assign.click({ timeout: 30_000 });
    await expect(remove).toBeVisible({ timeout: 30_000 });
    await remove.click();
    await expect.poll(assignmentCount, { timeout: 30_000 }).toBe(0);
    await expect(remove).toHaveCount(0);

    await page.reload();
    await waitForAppReady(page);
    await assign.click({ timeout: 30_000 });
    await expect(search).toBeEnabled();
    await expect(remove).toHaveCount(0);
  });

  test('opens the event and amendment linked from a todo @pr', async ({ e2eRun, page, seed }) => {
    const todoId = deterministicE2EUuid(`linked-todo:${seed.eventId}`);
    e2eRun.registerEntityId(todoId);
    await db()`
      insert into public.todo (id, title, status, creator_id, event_id, amendment_id)
      values (${todoId}::uuid, ${`${e2eRun.prefix} Linked Todo`}, 'pending', ${seed.userId}::uuid,
        ${seed.eventId}::uuid, ${seed.amendmentId}::uuid)
      on conflict (id) do nothing
    `;

    for (const path of [`/event/${seed.eventId}`, `/amendment/${seed.amendmentId}`]) {
      await page.goto(`/todos/${todoId}`);
      await waitForAppReady(page);
      const target = page.locator(
        `[data-action-id="todos.linked-targets.open.target"][href="${path}"]`
      );
      await expect(target).toBeVisible();
      await target.press('Enter');
      await expect(page).toHaveURL(new RegExp(`${path}/?$`));
    }
  });

  for (const layout of layouts) {
    test(`updates the visible ${layout} review when status and visibility change @pr @nightly`, async ({
      createFlowPage,
      e2eRun,
    }) => {
      await gotoTodo(createFlowPage, layout);
      await fillMinimalTodo(createFlowPage, `${e2eRun.prefix} Review`);

      const publicOption = createFlowPage.form
        .field('visibility')
        .locator('[data-create-option="public"]:visible');
      const publicLabel = (await publicOption.innerText()).trim();
      await createFlowPage.form.chooseOption('visibility', 'public');

      if (layout === 'carousel') await advanceCarousel(createFlowPage, 2);
      await createFlowPage.form.revealField('status');

      const completedOption = createFlowPage.form
        .field('status')
        .locator('[data-create-option="completed"]:visible');
      const completedLabel = (await completedOption.innerText()).trim();
      await createFlowPage.form.chooseOption('status', 'completed');

      if (layout === 'carousel') await advanceCarousel(createFlowPage, 2);

      const review = createFlowPage.form.field('review');
      await expect(review).toBeVisible();
      await expect(review).toContainText(completedLabel);
      await expect(review).toContainText(publicLabel);
    });
  }

  test('creates a minimal todo @nightly', async ({ createFlowPage, e2eRun }) => {
    await gotoTodo(createFlowPage);
    await fillMinimalTodo(createFlowPage, e2eRun.prefix);
    await submitSmokeAndExpectCreated(createFlowPage, {
      kind: 'todo',
      prefix: e2eRun.prefix,
    });
  });

  test('creates a todo with an explicit local deadline time @nightly @mobile', async ({
    createFlowPage,
    e2eRun,
    isMobile,
    page,
    seed,
  }) => {
    test.setTimeout(240_000);
    if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
    const prefix = `${e2eRun.prefix} Timed`;
    const deadline = await page.evaluate(() => {
      const time = new Date();
      time.setHours(14, 30, 0, 0);
      return {
        dateKey: time.toLocaleDateString(),
        timestamp: time.getTime(),
        displayTime: time.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }),
      };
    });
    await gotoTodo(createFlowPage, 'one_page');
    await fillMinimalTodo(createFlowPage, prefix);
    await createFlowPage.form.revealField('due-date-time');
    const field = createFlowPage.form.field('due-date-time');
    await expect
      .poll(() =>
        field.locator('[data-slot="calendar"]').evaluate(calendar => {
          const { left, right } = calendar.getBoundingClientRect();
          return Math.max(-left, right - document.documentElement.clientWidth, 0);
        })
      )
      .toBeLessThanOrEqual(1);
    const day = field.locator(`[data-day="${deadline.dateKey}"]`);
    if (isMobile) await day.tap({ timeout: 30_000 });
    else await day.click();
    await field.locator('input[type="time"]').fill('14:30');
    await submitSmokeAndExpectCreated(createFlowPage, { kind: 'todo', prefix });

    await expect
      .poll(
        async () => {
          const [todo] = await db()`
          select (extract(epoch from due_date) * 1000)::float8 as deadline
          from public.todo
          where creator_id = ${seed.userId}::uuid and title = ${`${prefix} Created Todo`}
        `;
          return todo?.deadline;
        },
        { timeout: 30_000 }
      )
      .toBe(deadline.timestamp);

    await page.goBack({ waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/\/todos\/[0-9a-f-]+\/?$/);
    await waitForAppReady(page);
    await expect(page.getByText(deadline.displayTime)).toBeVisible({ timeout: 30_000 });

    const comment = `${e2eRun.prefix} Todo comment`;
    await page.getByRole('button', { name: 'Add Comment', exact: true }).click();
    const commentInput = page.getByPlaceholder('Add a comment...').filter({ visible: true });
    await expect(commentInput).toHaveCount(1, { timeout: 60_000 });
    await commentInput.fill(comment);
    if (isMobile) await page.getByRole('button', { name: 'Post Comment', exact: true }).tap();
    else await commentInput.press('Control+Enter');
    await expect(page.getByText(comment, { exact: true })).toBeVisible();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(page);
    await expect(page.getByText(comment, { exact: true })).toBeVisible({ timeout: 30_000 });
  });

  test('archives and restores a completed todo @nightly', async ({ createFlowPage, e2eRun }) => {
    const prefix = `${e2eRun.prefix} Archive`;
    const title = `${prefix} Created Todo`;

    await gotoTodo(createFlowPage, 'one_page');
    await fillMinimalTodo(createFlowPage, prefix);
    await createFlowPage.form.chooseOption('status', 'completed');
    await submitSmokeAndExpectCreated(createFlowPage, { kind: 'todo', prefix });

    await createFlowPage.page.goBack({ waitUntil: 'domcontentloaded' });
    await expect(createFlowPage.page).toHaveURL(/\/todos\/[0-9a-f-]+\/?$/);
    const todoId = new URL(createFlowPage.page.url()).pathname.match(/\/todos\/([0-9a-f-]+)/)?.[1];
    expect(todoId).toBeTruthy();

    await createFlowPage.page.getByRole('button', { name: 'Archive', exact: true }).click();
    await createFlowPage.page
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Archive', exact: true })
      .click();
    await expect
      .poll(
        async () => {
          const [row] = await db()`select archived_at from public.todo where id = ${todoId}::uuid`;
          return row?.archived_at != null;
        },
        {
          timeout: 30_000,
          message: 'The archive mutation must be persisted before navigating away',
        }
      )
      .toBe(true);

    await createFlowPage.page.goto('/todos');
    await createFlowPage.page.getByRole('tab', { name: /Archived/ }).click();
    await expect(createFlowPage.page.getByText(title, { exact: true })).toBeVisible();

    await createFlowPage.page.getByText(title, { exact: true }).click();
    await expect(createFlowPage.page).toHaveURL(/\/todos\/[0-9a-f-]+\/?$/);
    await createFlowPage.page.getByRole('button', { name: 'Restore', exact: true }).click();
    await expect(
      createFlowPage.page.getByRole('button', { name: 'Archive', exact: true })
    ).toBeVisible();
    await expect
      .poll(
        async () => {
          const [row] = await db()`select archived_at from public.todo where id = ${todoId}::uuid`;
          return row?.archived_at === null;
        },
        {
          timeout: 30_000,
          message: 'The restore mutation must be persisted before navigating away',
        }
      )
      .toBe(true);
    await createFlowPage.page.goto('/todos');

    await createFlowPage.page.getByRole('tab', { name: /Completed/ }).click();
    await expect(createFlowPage.page.getByText(title, { exact: true })).toBeVisible();
  });
});
