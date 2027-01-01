import { db } from './fixtures/db';
import { governanceEntityId } from './fixtures/domains/governance';
import { gotoReady } from './fixtures/domains/groups';
import { expect, test } from './fixtures/test';

test('changes task status, cancels and confirms archiving, and restores the task @nightly @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(240_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const sql = db();
  const id = governanceEntityId(e2eRun, 'todo-lifecycle');
  const title = `${e2eRun.prefix} Lifecycle task`;
  await sql`
    insert into public.todo (id, creator_id, title, status, visibility)
    values (${id}::uuid, ${seed.userId}::uuid, ${title}, 'pending', 'private')
  `;

  const persisted = async () => {
    const [row] = await sql`
      select status, completed_at is not null as completed, archived_at is not null as archived
      from public.todo where id = ${id}::uuid
    `;
    return row;
  };
  const tab = (status: string) => page.locator(`[data-action-id="todos.tabs.status.${status}"]`);
  const task = page.getByRole('link', { name: title, exact: true });
  const action = (name: string) => page.locator(`[data-action-id="todos.archive.${name}"]`);
  const selectTab = async (status: string) => {
    await tab(status).click();
    await expect(tab(status)).toHaveAttribute('aria-selected', 'true');
  };

  await gotoReady(page, '/todos');
  await page.locator('[data-action-id="todos.header.view.list"]').click();
  const statusControl = page.getByRole('combobox', { name: `Status: ${title}`, exact: true });
  for (const [from, to, targetTab] of [
    ['pending', 'in_progress', 'in-progress'],
    ['in-progress', 'cancelled', 'cancelled'],
    ['cancelled', 'completed', 'completed'],
  ] as const) {
    await selectTab(from);
    await expect(statusControl).toBeEnabled({ timeout: 30_000 });
    await statusControl.selectOption(to);
    await expect.poll(persisted, { timeout: 30_000 }).toEqual({
      status: to,
      completed: to === 'completed',
      archived: false,
    });
    await expect(task).toHaveCount(0, { timeout: 30_000 });
    await selectTab(targetTab);
    await expect(statusControl).toHaveValue(to, { timeout: 30_000 });
  }

  await task.click();
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
  await action('open').click();
  const dialog = page.getByRole('alertdialog');
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(await persisted()).toEqual({ status: 'completed', completed: true, archived: false });

  await action('open').click();
  await expect(action('confirm')).toBeInViewport({ ratio: 0.99 });
  await action('confirm').click();
  await expect.poll(persisted, { timeout: 30_000 }).toEqual({
    status: 'completed',
    completed: true,
    archived: true,
  });

  await gotoReady(page, '/todos');
  await selectTab('completed');
  await expect(task).toHaveCount(0);
  await selectTab('archived');
  await expect(task).toBeVisible({ timeout: 30_000 });
  await expect(statusControl).toBeDisabled();
  await task.click();
  await expect(action('restore')).toBeVisible({ timeout: 30_000 });
  await action('restore').click();
  await expect.poll(persisted, { timeout: 30_000 }).toEqual({
    status: 'completed',
    completed: true,
    archived: false,
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(action('open')).toBeVisible({ timeout: 30_000 });
  await gotoReady(page, '/todos');
  await selectTab('archived');
  await expect(task).toHaveCount(0);
  await selectTab('completed');
  await expect(task).toBeVisible({ timeout: 30_000 });
});
