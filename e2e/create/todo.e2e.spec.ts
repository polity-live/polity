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

async function selectCurrentTodoDeadline(
  createFlowPage: Parameters<typeof gotoTodo>[0],
  options: { optional?: boolean } = {}
) {
  if (!options.optional) await createFlowPage.form.revealField('due-date-time');
  const field = createFlowPage.form.field('due-date-time');
  if (options.optional && (!(await field.count()) || !(await field.isVisible()))) return false;

  const localDateKey = await createFlowPage.page.evaluate(() => new Date().toLocaleDateString());
  await field.locator(`[data-day="${localDateKey}"]`).click();
  return true;
}

test.describe('create/todo', () => {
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

  test('creates a todo with an explicit local deadline time @nightly', async ({
    createFlowPage,
    e2eRun,
  }) => {
    await gotoTodo(createFlowPage, 'one_page');
    await fillMinimalTodo(createFlowPage, `${e2eRun.prefix} Timed`);
    await selectCurrentTodoDeadline(createFlowPage);
    await createFlowPage.form.field('due-date-time').locator('input[type="time"]').fill('14:30');
    await submitSmokeAndExpectCreated(createFlowPage, {
      kind: 'todo',
      prefix: `${e2eRun.prefix} Timed`,
    });

    await createFlowPage.page.goBack({ waitUntil: 'domcontentloaded' });
    await expect(createFlowPage.page).toHaveURL(/\/todos\/[0-9a-f-]+\/?$/);

    const comment = `${e2eRun.prefix} Todo comment`;
    await createFlowPage.page.getByRole('button', { name: 'Add Comment', exact: true }).click();
    const commentInput = createFlowPage.page
      .getByPlaceholder('Add a comment...')
      .filter({ visible: true });
    await expect(commentInput).toHaveCount(1, { timeout: 60_000 });
    await commentInput.fill(comment);
    await commentInput.press('Control+Enter');
    await expect(createFlowPage.page.getByText(comment, { exact: true })).toBeVisible();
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
