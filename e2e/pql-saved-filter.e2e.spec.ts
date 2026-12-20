import { db } from './fixtures/db';
import { waitForAppReady } from './fixtures/readiness';
import { deterministicE2EUuid } from './fixtures/run';
import { expect, test } from './fixtures/test';

test('validates, saves, applies, restores, and deletes a task query @nightly @mobile', async ({
  e2eRun,
  page,
  seed,
  isMobile,
}) => {
  test.setTimeout(240_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 720 });
  const taskA = `${e2eRun.prefix} Council draft`;
  const taskB = `${e2eRun.prefix} Public notice`;
  const councilId = deterministicE2EUuid(`${e2eRun.prefix}:council-todo`);
  const noticeId = deterministicE2EUuid(`${e2eRun.prefix}:notice-todo`);
  e2eRun.registerEntityId(councilId);
  e2eRun.registerEntityId(noticeId);
  const sql = db();
  await sql`
    insert into public.todo (id, title, status, creator_id, visibility)
    values
      (${councilId}::uuid, ${taskA}, 'pending', ${seed.userId}::uuid, 'public'),
      (${noticeId}::uuid, ${taskB}, 'pending', ${seed.userId}::uuid, 'public')
  `;
  const label = 'Council drafts only';
  const savedQuery = async () => {
    const [row] = await sql`
      select query, is_active from public.pql_filter
      where user_id = ${seed.userId}::uuid and label = ${label}
    `;
    return row ?? null;
  };
  await page.goto('/todos', { waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  const council = page.getByText(taskA, { exact: true });
  const notice = page.getByText(taskB, { exact: true });
  await expect(council).toBeVisible({ timeout: 45_000 });
  await expect(notice).toBeVisible();
  const openCustomFilters = async () => {
    await page.locator('[data-action-id="pql.toolbar.filters.toggle"]').click();
    await page.locator('[data-action-id="pql.toolbar.custom-filters.toggle"]').click();
  };
  await openCustomFilters();
  await page.locator('[data-action-id="pql.toolbar.custom-filter.add"]').click();
  const builder = page.getByRole('dialog');
  await builder.getByLabel('Name', { exact: true }).fill(label);
  const query = builder.locator('[data-action-id="pql.query-editor.query.change"]');
  const save = builder.locator('[data-action-id="pql.filter-builder.save"]');
  await query.fill('missing_field = "Council draft"');
  await expect(query).toHaveAttribute('aria-invalid', 'true');
  await expect(save).toBeDisabled();
  await query.fill('title contains "Council draft"');
  await expect(query).not.toHaveAttribute('aria-invalid', 'true');
  await save.click();
  await expect(builder).toBeHidden();
  await expect.poll(savedQuery, { timeout: 30_000 }).toMatchObject({
    query: expect.stringContaining('Council draft'),
    is_active: false,
  });

  await page.locator('[data-action-id="pql.toolbar.custom-filter.apply.toggle"]').click();
  await expect(council).toBeVisible();
  await expect(notice).toHaveCount(0);
  await expect.poll(savedQuery, { timeout: 30_000 }).toMatchObject({ is_active: true });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  await expect(page.getByRole('button', { name: /Remove Council drafts only/i })).toBeVisible({
    timeout: 45_000,
  });
  await expect(council).toBeVisible();
  await expect(notice).toHaveCount(0);

  await openCustomFilters();
  await page.locator('[data-action-id="pql.toolbar.custom-filter.delete"]').click();
  await expect.poll(savedQuery, { timeout: 30_000 }).toBeNull();
  await expect(council).toBeVisible();
  await expect(notice).toBeVisible();
});
