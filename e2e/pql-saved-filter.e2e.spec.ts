import type { Locator, Page } from '@playwright/test';
import { ensureE2EAuthUser } from './fixtures/auth';
import { db, rejectFixtureWrites } from './fixtures/db';
import { gotoReady, openGroupActorPage, seedActiveMembership } from './fixtures/domains/groups';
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
  await expect(builder).toBeHidden({ timeout: 30_000 });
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

const action = (scope: Page | Locator, id: string) => scope.locator(`[data-action-id="${id}"]`);
const toolbar = (scope: Page | Locator) => scope.locator('[data-slot="pql-toolbar-surface"]');
const activate = (control: Locator, mobile: boolean) =>
  mobile ? control.tap({ timeout: 12_000 }) : control.press('Enter', { timeout: 12_000 });

async function openSavedFilters(surface: Locator, mobile: boolean) {
  const filters = action(surface, 'pql.toolbar.filters.toggle');
  if ((await filters.count()) && (await filters.getAttribute('aria-expanded')) === 'false') {
    await activate(filters, mobile);
  }
  const custom = action(surface, 'pql.toolbar.custom-filters.toggle');
  if ((await custom.getAttribute('aria-expanded')) !== 'true') await activate(custom, mobile);
}

async function saveFilter(page: Page, mobile: boolean, label: string, query: string) {
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name', { exact: true }).fill(label);
  const editor = action(dialog, 'pql.query-editor.query.change');
  await editor.fill(query);
  await expect(editor).not.toHaveAttribute('aria-invalid', 'true');
  const save = action(dialog, 'pql.filter-builder.save');
  await expect(save).toBeEnabled();
  await activate(save, mobile);
  await expect(dialog).toBeHidden({ timeout: 30_000 });
}

test('keeps a task filter draft visible until saving finishes after reconnecting @nightly @mobile', async ({
  context,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(180_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  await gotoReady(page, '/todos');
  const taskToolbar = toolbar(page);
  await openSavedFilters(taskToolbar, isMobile);
  await activate(action(taskToolbar, 'pql.toolbar.custom-filter.add'), isMobile);
  const dialog = page.getByRole('dialog');
  const name = dialog.getByLabel('Name', { exact: true });
  const query = dialog.getByLabel('Query', { exact: true });
  const save = action(dialog, 'pql.filter-builder.save');
  const label = 'Save filter after reconnect';
  const source = 'status == pending';
  await name.fill(label);
  await query.fill(source);
  await expect(save).toBeEnabled();

  await context.setOffline(true);
  try {
    await expect(page.getByTestId('connection-status')).toHaveAttribute(
      'data-connection-state',
      'disconnected'
    );
    await activate(save, isMobile);
    await expect(dialog).toBeVisible();
    await expect(save).toBeDisabled();
    await expect(name).toHaveValue(label);
    await expect(query).toHaveValue(source);
  } finally {
    await context.setOffline(false);
  }

  await expect(dialog).toBeHidden({ timeout: 45_000 });
  await expect
    .poll(
      () =>
        db()`select query from public.pql_filter where user_id = ${seed.userId}::uuid and label = ${label}`,
      { timeout: 30_000 }
    )
    .toEqual([{ query: source }]);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  await openSavedFilters(taskToolbar, isMobile);
  await expect(taskToolbar.getByRole('button', { name: new RegExp(label) })).toBeVisible();
});

test('preserves new and edited task filters after a rejected save and allows retry @pr @mobile', async ({
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(240_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const sql = db();
  const rejectedLabel = 'Rejected task filter';
  const label = 'Saved task filter';
  const original = 'status == pending';
  const edited = 'status == completed';
  const readRows = () =>
    sql`select id, label, query from public.pql_filter where user_id = ${seed.userId}::uuid`;
  const dialog = page.getByRole('dialog');
  const name = dialog.getByLabel('Name', { exact: true });
  const query = dialog.getByLabel('Query', { exact: true });
  const save = action(dialog, 'pql.filter-builder.save');
  const failure = dialog.getByRole('alert').filter({ hasText: /could not be saved/i });
  const submitRejectedDraft = async (draft: string) => {
    await name.fill(rejectedLabel);
    await query.fill(draft);
    await activate(save, isMobile);
    await expect(failure).toBeVisible({ timeout: 35_000 });
    await expect(name).toHaveValue(rejectedLabel);
    await expect(query).toHaveValue(draft);
    await expect(save).toBeEnabled();
  };
  const retryWithValidName = async () => {
    await name.fill(label);
    await activate(save, isMobile);
    await expect(dialog).toBeHidden({ timeout: 35_000 });
  };
  const clearRejection = await rejectFixtureWrites('pql_filter', seed.userId, [
    { column: 'user_id', value: seed.userId },
    { column: 'label', value: rejectedLabel },
  ]);
  try {
    await gotoReady(page, '/todos');
    const taskToolbar = toolbar(page);
    await openSavedFilters(taskToolbar, isMobile);
    await activate(action(taskToolbar, 'pql.toolbar.custom-filter.add'), isMobile);
    await submitRejectedDraft(original);
    expect(await readRows()).toEqual([]);
    await retryWithValidName();
    const [persisted] = await readRows();
    expect(persisted).toMatchObject({ label, query: original });

    await activate(action(taskToolbar, 'pql.toolbar.custom-filter.edit'), isMobile);
    await expect(query).toHaveValue(original);
    await submitRejectedDraft(edited);
    expect(await readRows()).toEqual([persisted]);
    await retryWithValidName();
    expect(await readRows()).toEqual([{ ...persisted, query: edited }]);
  } finally {
    await page.close();
    await clearRejection();
  }
});

test('keeps a reopened filter dialog open when an earlier save finishes @nightly @mobile', async ({
  context,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(180_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  await gotoReady(page, '/todos');
  const taskToolbar = toolbar(page);
  const newFilter = action(taskToolbar, 'pql.toolbar.custom-filter.add');
  const dialog = page.getByRole('dialog');
  const name = dialog.getByLabel('Name', { exact: true });
  const query = dialog.getByLabel('Query', { exact: true });
  const save = action(dialog, 'pql.filter-builder.save');
  await openSavedFilters(taskToolbar, isMobile);
  await activate(newFilter, isMobile);
  await name.fill('First filter');
  await query.fill('status == pending');
  await expect(save).toBeEnabled();

  await context.setOffline(true);
  try {
    await expect(page.getByTestId('connection-status')).toHaveAttribute(
      'data-connection-state',
      'disconnected'
    );
    await activate(save, isMobile);
    await expect(save).toBeDisabled();
    await activate(action(dialog, 'pql.filter-builder.cancel'), isMobile);
    await expect(dialog).toBeHidden();
    await activate(newFilter, isMobile);
    await expect(dialog).toBeVisible();
    await expect(name).toHaveValue('');
  } finally {
    await context.setOffline(false);
  }
  const sql = db();
  await expect
    .poll(
      () => sql`select label, query from public.pql_filter where user_id = ${seed.userId}::uuid`,
      { timeout: 45_000 }
    )
    .toEqual([{ label: 'First filter', query: 'status == pending' }]);
  await expect(dialog).toBeVisible();
  await expect(name).toBeEnabled();
  await name.fill('Second filter');
  await query.fill('status == completed');
  await expect(name).toHaveValue('Second filter');
  await expect(query).toHaveValue('status == completed');
});

test('saves and restores a group task filter within the group workspace @nightly @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(180_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const sql = db();
  const pending = `${e2eRun.prefix} Pending group task`;
  const completed = `${e2eRun.prefix} Completed group task`;
  for (const [status, title] of [
    ['pending', pending],
    ['completed', completed],
  ] as const) {
    const id = deterministicE2EUuid(`${e2eRun.prefix}:group-task:${status}`);
    e2eRun.registerEntityId(id);
    await sql`insert into public.todo (id, title, status, creator_id, group_id, visibility)
      values (${id}::uuid, ${title}, ${status}, ${seed.userId}::uuid, ${seed.groupId}::uuid, 'public')`;
  }

  const route = `/group/${seed.groupId}/operation#todos`;
  const groupTasks = page.locator('#todos');
  const groupToolbar = toolbar(groupTasks);
  const pendingCard = groupTasks.getByText(pending, { exact: true });
  const completedCard = groupTasks.getByText(completed, { exact: true });
  const label = 'Pending group work';
  const query = 'status == pending';
  await gotoReady(page, route);
  await expect(pendingCard).toBeVisible({ timeout: 45_000 });
  await expect(completedCard).toBeVisible();
  await openSavedFilters(groupToolbar, isMobile);
  await activate(action(groupToolbar, 'pql.toolbar.custom-filter.add'), isMobile);
  await saveFilter(page, isMobile, label, query);
  await activate(action(groupToolbar, 'pql.toolbar.custom-filter.apply.toggle'), isMobile);
  await expect(pendingCard).toBeVisible();
  await expect(completedCard).toHaveCount(0);

  const readStoredFilter = () => sql`
    select group_id, storage_key, query, is_active from public.pql_filter
    where user_id = ${seed.userId}::uuid and label = ${label}
  `;
  await expect.poll(readStoredFilter, { timeout: 30_000 }).toEqual([
    {
      group_id: seed.groupId,
      storage_key: `group-${seed.groupId}-todos`,
      query,
      is_active: true,
    },
  ]);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  await expect(groupToolbar.getByRole('button', { name: `Remove ${label}` })).toBeVisible({
    timeout: 30_000,
  });
  await expect(pendingCard).toBeVisible();
  await expect(completedCard).toHaveCount(0);
});

test('completes German task queries in place and retains their meaning in English @nightly @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(240_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const sql = db();
  const tasks = ['Pending with date', 'Pending without date', 'Completed with date'].map(label => {
    const id = deterministicE2EUuid(`${e2eRun.prefix}:${label}`);
    e2eRun.registerEntityId(id);
    return { id, title: `${e2eRun.prefix} ${label}` };
  });
  const [matching, noDate, completed] = tasks;
  await sql`
    update public.user_preference set language = 'de' where user_id = ${seed.userId}::uuid;
    insert into public.todo (id, title, status, due_date, creator_id, visibility)
    values
      (${matching.id}::uuid, ${matching.title}, 'pending', now() + interval '1 day', ${seed.userId}::uuid, 'public'),
      (${noDate.id}::uuid, ${noDate.title}, 'pending', null, ${seed.userId}::uuid, 'public'),
      (${completed.id}::uuid, ${completed.title}, 'completed', now() + interval '1 day', ${seed.userId}::uuid, 'public');
  `;

  await gotoReady(page, '/todos');
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  const result = (title: string) => page.getByText(title, { exact: true });
  for (const task of tasks) await expect(result(task.title)).toBeVisible({ timeout: 45_000 });

  const taskToolbar = toolbar(page);
  await openSavedFilters(taskToolbar, isMobile);
  await activate(action(taskToolbar, 'pql.toolbar.custom-filter.add'), isMobile);
  const dialog = page.getByRole('dialog');
  const editor = action(dialog, 'pql.query-editor.query.change');
  const suggestions = action(dialog, 'pql.query-editor.suggestion.select');
  const choose = (label: string) => {
    const suggestion = suggestions.filter({ has: page.getByText(label, { exact: true }) });
    return isMobile ? suggestion.tap({ timeout: 12_000 }) : suggestion.click({ timeout: 12_000 });
  };

  await editor.fill('due_date ');
  await choose('IS SET');
  const completedDueDate = 'due_date IS SET ';
  await expect(editor).toHaveValue(completedDueDate);
  await expect
    .poll(() => editor.evaluate((input: HTMLTextAreaElement) => input.selectionStart))
    .toBe(completedDueDate.length);
  await editor.fill('due_date IS');
  await expect(editor).toHaveValue('due_date IS');
  await expect(suggestions).toHaveCount(1);
  await expect(suggestions.getByText('SET', { exact: true })).toBeVisible();
  if (isMobile) await choose('SET');
  else await editor.press('Enter');
  await expect(editor).toHaveValue('due_date IS SET ');

  await editor.fill('status ');
  await choose('IN');
  await expect.soft(editor).toHaveValue('status IN (');

  await editor.fill('status IN (pending) AND due_date IS SET');
  const position = 'status IN (pen'.length;
  await editor.evaluate((element: HTMLTextAreaElement, offset) => {
    element.setSelectionRange(offset + 1, offset + 1);
  }, position);
  await editor.press('ArrowLeft');
  await expect(suggestions.getByText('Ausstehend', { exact: true })).toBeVisible();
  if (isMobile) await choose('Ausstehend');
  else await editor.press('Enter');
  const query = 'status IN (pending) AND due_date IS SET';
  await expect(editor).toHaveValue(query);
  await expect(editor).not.toHaveAttribute('aria-invalid', 'true');

  const label = 'Pending dated tasks';
  await dialog.getByLabel('Name', { exact: true }).fill(label);
  await activate(action(dialog, 'pql.filter-builder.save'), isMobile);
  await expect(dialog).toBeHidden({ timeout: 30_000 });
  await activate(action(taskToolbar, 'pql.toolbar.custom-filter.apply.toggle'), isMobile);
  await expect(result(matching.title)).toBeVisible();
  await expect(result(noDate.title)).toHaveCount(0);
  await expect(result(completed.title)).toHaveCount(0);
  await expect
    .poll(
      async () =>
        (
          await sql`
    select query, is_active from public.pql_filter
    where user_id = ${seed.userId}::uuid and label = ${label}
  `
        )[0],
      { timeout: 30_000 }
    )
    .toMatchObject({ query, is_active: true });

  await gotoReady(page, `/user/${seed.userId}/settings?tab=preferences`);
  const languageButton = action(page, 'navigation.language.popover.open');
  await activate(languageButton, isMobile);
  await activate(action(page, 'navigation.language.popover.english'), isMobile);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');

  await gotoReady(page, '/todos');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('button', { name: `Remove ${label}` })).toBeVisible({
    timeout: 45_000,
  });
  await expect(result(matching.title)).toBeVisible();
  await expect(result(noDate.title)).toHaveCount(0);
  await expect(result(completed.title)).toHaveCount(0);
});

test('keeps legacy German task and payment filters applied after switching to English @nightly @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(300_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const sql = db();
  const fixtureId = (name: string) => {
    const id = deterministicE2EUuid(`${e2eRun.prefix}:${name}`);
    e2eRun.registerEntityId(id);
    return id;
  };
  const taskTitle = (name: string) => `${e2eRun.prefix} ${name}`;
  const tasks = [
    { title: taskTitle('Pending tomorrow'), status: 'pending', priority: 'high', dated: true },
    {
      title: taskTitle('In progress tomorrow'),
      status: 'in_progress',
      priority: 'high',
      dated: true,
    },
    { title: taskTitle('Completed tomorrow'), status: 'completed', priority: 'high', dated: true },
    { title: taskTitle('Low priority tomorrow'), status: 'pending', priority: 'low', dated: true },
    { title: taskTitle('Pending without date'), status: 'pending', priority: 'high', dated: false },
  ];
  const payments = [
    { title: 'Membership dues received', type: 'membership_fee', income: true },
    { title: 'Donation received', type: 'donation', income: true },
    { title: 'Membership dues paid', type: 'membership_fee', income: false },
  ];
  const taskLabel = 'Saved German tasks';
  const paymentLabel = 'Saved German dues';
  const taskQuery =
    'status IN ("Ausstehend", "In Bearbeitung") AND priority == "Hoch" AND due_date_preset == "Morgen"';
  const paymentQuery = 'direction == "Einkommen" AND type == "Mitgliedsbeitrag"';
  await sql`update public.user_preference set language = 'de' where user_id = ${seed.userId}::uuid`;
  for (const task of tasks) {
    await sql`insert into public.todo (id, title, status, priority, due_date, creator_id, visibility)
      values (${fixtureId(task.title)}::uuid, ${task.title}, ${task.status}, ${task.priority},
        case when ${task.dated}::boolean then
          ((now() at time zone 'Europe/Berlin')::date + interval '1 day 12 hours') at time zone 'Europe/Berlin'
        else null end, ${seed.userId}::uuid, 'public')`;
  }
  for (const payment of payments) {
    await sql`insert into public.payment (id, label, amount, currency, type,
      payer_user_id, payer_group_id, receiver_user_id, receiver_group_id)
      values (${fixtureId(payment.title)}::uuid, ${payment.title}, 25, 'EUR', ${payment.type},
        ${payment.income ? seed.userId : null}, ${payment.income ? null : seed.groupId},
        ${payment.income ? null : seed.userId}, ${payment.income ? seed.groupId : null})`;
  }
  await sql`insert into public.pql_filter (id, user_id, storage_key, group_id, label, query, is_active)
    values (${fixtureId('legacy-task-filter')}::uuid, ${seed.userId}::uuid,
      'todos-page', null, ${taskLabel}, ${taskQuery}, true),
      (${fixtureId('legacy-payment-filter')}::uuid, ${seed.userId}::uuid,
        ${`group-${seed.groupId}-payments`}, ${seed.groupId}::uuid, ${paymentLabel}, ${paymentQuery}, true)`;

  const paymentRoute = `/group/${seed.groupId}/operation#payments`;
  const paymentSection = page.locator('#payments');
  const checkMatches = async (language: 'de' | 'en') => {
    await gotoReady(page, '/todos');
    await expect(page.locator('html')).toHaveAttribute('lang', language, { timeout: 30_000 });
    await expect(page.getByRole('button', { name: new RegExp(taskLabel) })).toBeVisible({
      timeout: 35_000,
    });
    for (const [index, task] of tasks.entries()) {
      await expect.soft(page.getByText(task.title, { exact: true })).toHaveCount(index < 2 ? 1 : 0);
    }

    await gotoReady(page, paymentRoute);
    await expect(
      paymentSection.getByRole('button', { name: new RegExp(paymentLabel) })
    ).toBeVisible({
      timeout: 35_000,
    });
    for (const [index, payment] of payments.entries()) {
      await expect
        .soft(paymentSection.getByText(payment.title, { exact: true }))
        .toHaveCount(index === 0 ? 1 : 0);
    }
  };

  await checkMatches('de');
  await gotoReady(page, `/user/${seed.userId}/settings?tab=preferences`);
  const languagePicker = action(page, 'navigation.language.popover.open');
  await expect(languagePicker).toBeEnabled();
  await activate(languagePicker, isMobile);
  await activate(action(page, 'navigation.language.popover.english'), isMobile);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en', { timeout: 30_000 });
  await expect
    .poll(
      async () =>
        (
          await sql`
    select language from public.user_preference where user_id = ${seed.userId}::uuid
  `
        )[0]?.language,
      { timeout: 30_000 }
    )
    .toBe('en');

  await checkMatches('en');
  expect(
    await sql`
    select query, is_active from public.pql_filter
    where user_id = ${seed.userId}::uuid order by storage_key
  `
  ).toEqual([
    { query: paymentQuery, is_active: true },
    { query: taskQuery, is_active: true },
  ]);
});

test('finds group documents by collaborator and shares a saved query across both document lists @nightly @mobile', async ({
  browser,
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(300_000);
  const viewport = { width: 320, height: 740 };
  if (isMobile) await page.setViewportSize(viewport);
  const sql = db();
  const peer = e2eRun.actor('group-document-collaborator');
  await ensureE2EAuthUser(peer);
  const peerMembership = await seedActiveMembership(e2eRun.prefix, seed.groupId, peer.id);
  const peerName = 'Jordan Document Reviewer';
  const privateName = 'Robin Private Reviewer';
  const makeId = (name: string) => {
    const id = deterministicE2EUuid(`${e2eRun.prefix}:${name}`);
    e2eRun.registerEntityId(id);
    return id;
  };
  const amendments = [seed.amendmentId, makeId('budget-amendment'), makeId('linked-proposal')];
  const documents = [makeId('briefing-doc'), makeId('budget-doc'), makeId('proposal-doc')];
  const titles = ['Council briefing', 'Budget note', 'Linked proposal text'];
  const content = JSON.stringify([{ type: 'p', children: [{ text: 'QA group document' }] }]);
  await sql`
    insert into public.action_right (id, resource, action, role_id, group_id, created_at)
    select ${makeId('document-reader-right')}, 'groupDocuments', 'view', role_id, ${seed.groupId}, now()
    from public.group_membership_role where group_membership_id=${peerMembership};
    update public."user" set first_name = ${peerName}, last_name = '' where id=${peer.id};
    update public."user" set first_name = ${privateName}, last_name = '', visibility = 'private'
    where id=${seed.extraUserId};
    update public.amendment set title=${titles[0]} where id=${amendments[0]};
    insert into public.amendment (id,title,code,created_by_id,group_id,visibility)
    values
      (${amendments[1]},${titles[1]},${`${e2eRun.prefix}-budget`},${seed.userId},${seed.groupId},'public'),
      (${amendments[2]},${titles[2]},${`${e2eRun.prefix}-proposal`},${seed.userId},${seed.groupId},'public');
    insert into public.document (id,amendment_id,content,updated_at)
    values (${documents[0]},${amendments[0]},${content}::jsonb,now() - interval '1 minute'),
      (${documents[1]},${amendments[1]},${content}::jsonb,now() - interval '2 minutes'),
      (${documents[2]},${amendments[2]},${content}::jsonb,now());
    update public.amendment set document_id=${documents[2]} where id=${amendments[2]};
    insert into public.document_collaborator (id,document_id,user_id,status,visibility)
    values (${makeId('briefing-owner')},${documents[0]},${seed.userId},'active','group'),
      (${makeId('briefing-reviewer')},${documents[0]},${peer.id},'collaborator',''),
      (${makeId('briefing-private-reviewer')},${documents[0]},${seed.extraUserId},'active','group');
  `;
  const [actor] = await sql`select first_name,last_name from public."user" where id=${seed.userId}`;
  const collaborator = [actor.first_name, actor.last_name].filter(Boolean).join(' ');
  expect(collaborator).toBeTruthy();
  const editorRoute = `/group/${seed.groupId}/editor`;
  const operationRoute = `/group/${seed.groupId}/operation`;
  const searchLabel = 'Search documents and collaborators...';
  const documentToolbar = toolbar(page).filter({ has: page.getByPlaceholder(searchLabel) });
  const briefing = page.getByText(titles[0], { exact: true });
  const briefingCard = page.locator(`a[href="${editorRoute}/${documents[0]}"]`);
  const budget = page.getByText(titles[1], { exact: true });
  const proposal = page.getByText(titles[2], { exact: true });
  const label = 'Council documents ready for review at the next committee meeting';
  const initialQuery = `collaborator_keys in ("${peer.id}") and title contains "briefing"`;
  const saved = async () =>
    (
      await sql`select query,is_active from public.pql_filter
    where user_id=${seed.userId} and group_id=${seed.groupId}
      and storage_key=${`group-${seed.groupId}-documents`} and label=${label}`
    )[0] ?? null;

  await gotoReady(page, editorRoute);
  await expect(briefing).toBeVisible({ timeout: 35_000 });
  await expect.soft(briefingCard).toContainText('2 collaborators', { timeout: 4000 });
  await expect(budget).toBeVisible();
  await expect.soft(proposal).toHaveCount(0, { timeout: 2500 });
  const search = documentToolbar.getByPlaceholder(searchLabel);
  await search.fill(collaborator);
  await expect.soft(briefing).toBeVisible({ timeout: 4000 });
  await expect.soft(briefingCard).toContainText('2 collaborators', { timeout: 4000 });
  await expect(budget).toHaveCount(0);
  await search.fill(privateName);
  await expect(page.getByText('No documents match the current search and filters.')).toBeVisible();
  await search.fill(peerName);
  await expect(briefing).toBeVisible({ timeout: 4000 });
  await expect(briefingCard).toContainText('2 collaborators');
  await expect(budget).toHaveCount(0);
  await search.fill('');
  await expect(budget).toBeVisible();

  await openSavedFilters(documentToolbar, isMobile);
  await activate(action(documentToolbar, 'pql.toolbar.custom-filter.add'), isMobile);
  const builder = page.getByRole('dialog');
  const editor = action(builder, 'pql.query-editor.query.change');
  const suggestions = action(builder, 'pql.query-editor.suggestion.select');
  await editor.fill('collaborator_keys in (');
  await expect(suggestions.getByText(peerName, { exact: true })).toBeVisible();
  await expect(suggestions.getByText(privateName, { exact: true })).toHaveCount(0);
  await saveFilter(page, isMobile, label, initialQuery);
  await expect
    .poll(saved, { timeout: 30_000 })
    .toMatchObject({ query: initialQuery, is_active: false });
  await activate(action(documentToolbar, 'pql.toolbar.custom-filter.apply.toggle'), isMobile);
  await expect(briefing).toBeVisible();
  await expect(budget).toHaveCount(0);
  await expect.poll(saved, { timeout: 30_000 }).toMatchObject({ is_active: true });
  const reader = await openGroupActorPage(
    browser,
    peer,
    isMobile ? { viewport, hasTouch: true, isMobile: true } : undefined
  );
  try {
    await gotoReady(reader.page, editorRoute);
    await expect(reader.page.getByText(titles[1], { exact: true })).toBeVisible({
      timeout: 35_000,
    });
    await expect(reader.page.getByRole('button', { name: 'New Document' })).toHaveCount(0);
    await expect(action(reader.page, 'pql.toolbar.active-badge.clear')).toHaveCount(0);
    await reader.page.getByPlaceholder(searchLabel).fill(collaborator);
    await expect(reader.page.getByText(titles[0], { exact: true })).toBeVisible();
    await expect(reader.page.getByText(titles[1], { exact: true })).toHaveCount(0);
  } finally {
    await reader.close();
  }
  await expect.soft
    .poll(() =>
      action(documentToolbar, 'pql.toolbar.active-badge.clear').evaluate(button => {
        const bounds = button.getBoundingClientRect();
        return bounds.left >= 0 && bounds.right <= document.documentElement.clientWidth;
      })
    )
    .toBe(true);

  await gotoReady(page, operationRoute);
  await expect(action(documentToolbar, 'pql.toolbar.active-badge.clear')).toBeVisible();
  await expect(briefing).toBeVisible({ timeout: 35_000 });
  await expect(budget).toHaveCount(0);
  await openSavedFilters(documentToolbar, isMobile);
  await activate(action(documentToolbar, 'pql.toolbar.custom-filter.edit'), isMobile);
  const budgetQuery = 'title contains "Budget"';
  await saveFilter(page, isMobile, label, budgetQuery);
  await expect.poll(saved, { timeout: 30_000 }).toEqual({ query: budgetQuery, is_active: true });
  await expect(budget).toBeVisible();
  await expect(briefing).toHaveCount(0);
  await gotoReady(page, editorRoute);
  await expect(budget).toBeVisible();
  await expect(briefing).toHaveCount(0);
  await openSavedFilters(documentToolbar, isMobile);
  await activate(action(documentToolbar, 'pql.toolbar.custom-filter.delete'), isMobile);
  await expect.poll(saved, { timeout: 30_000 }).toBeNull();
  await expect(briefing).toBeVisible();
  await expect(budget).toBeVisible();
  await expect.soft(proposal).toHaveCount(0, { timeout: 2500 });
});

test('combines and restores payment queries using recorded amounts, direction and currency @nightly @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(240_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const sql = db();
  const payments = [
    { title: 'Council donation in euros', amount: 75.5, currency: 'EUR', income: true },
    { title: 'Small euro donation', amount: 20, currency: 'EUR', income: true },
    { title: 'Paper and supplies', amount: 115, currency: 'EUR', income: false },
    { title: 'Council donation in dollars', amount: 80.5, currency: 'USD', income: true },
  ];
  for (const [index, item] of payments.entries()) {
    const id = deterministicE2EUuid(`${e2eRun.prefix}:payment-query:${index}`);
    e2eRun.registerEntityId(id);
    await sql`insert into public.payment (id, label, amount, currency, type,
      payer_user_id, payer_group_id, receiver_user_id, receiver_group_id)
      values (${id},${item.title},${item.amount},${item.currency},
        ${item.income ? 'donation' : 'material'},${item.income ? seed.userId : null},
        ${item.income ? null : seed.groupId},${item.income ? null : seed.userId},
        ${item.income ? seed.groupId : null})`;
  }
  const route = `/group/${seed.groupId}/operation#payments`;
  const section = page.locator('#payments');
  const paymentToolbar = toolbar(section);
  const label = 'Council income of at least 50.50 in the recorded currency';
  const originalQuery = 'direction == "income" and amount >= 50.5';
  const saved = async () =>
    (
      await sql`select query,is_active from public.pql_filter
    where user_id=${seed.userId} and group_id=${seed.groupId}
      and storage_key=${`group-${seed.groupId}-payments`} and label=${label}`
    )[0] ?? null;
  const row = (index: number) => section.getByText(payments[index].title, { exact: true });
  const count = (value: number) =>
    expect(section.getByText(`${value} of 4 payments shown`, { exact: true })).toBeVisible({
      timeout: 30_000,
    });

  await gotoReady(page, route);
  await count(4);
  await openSavedFilters(paymentToolbar, isMobile);
  await activate(action(paymentToolbar, 'pql.toolbar.custom-filter.add'), isMobile);
  await saveFilter(page, isMobile, label, originalQuery);
  await expect.poll(saved, { timeout: 30_000 }).toEqual({ query: originalQuery, is_active: false });
  await activate(action(paymentToolbar, 'pql.toolbar.custom-filter.apply.toggle'), isMobile);
  await count(2);
  await expect(row(0)).toBeVisible();
  await expect(row(3)).toBeVisible();
  await expect(row(1)).toHaveCount(0);
  await expect(row(2)).toHaveCount(0);

  await activate(action(paymentToolbar, 'pql.toolbar.field-filters.toggle'), isMobile);
  await activate(
    action(paymentToolbar, 'pql.toolbar.quick-filter.toggle').and(
      paymentToolbar.getByRole('button', { name: 'EUR', exact: true })
    ),
    isMobile
  );
  await count(1);
  await expect(row(0)).toBeVisible();
  await expect(row(3)).toHaveCount(0);
  const search = paymentToolbar.getByPlaceholder(/Search payments, counterparties/);
  await search.fill(payments[2].title);
  await count(0);
  await expect(
    section.getByText(/No payments match the current search and filters/i)
  ).toBeVisible();
  await expect.poll(saved, { timeout: 30_000 }).toEqual({ query: originalQuery, is_active: true });

  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  await count(2);
  await expect(row(3)).toBeVisible();
  await openSavedFilters(paymentToolbar, isMobile);
  await activate(action(paymentToolbar, 'pql.toolbar.custom-filter.edit'), isMobile);
  const expenseQuery = 'direction == "expense" and amount > 100';
  await saveFilter(page, isMobile, label, expenseQuery);
  await expect.poll(saved, { timeout: 30_000 }).toEqual({ query: expenseQuery, is_active: true });
  await count(1);
  await expect(row(2)).toBeVisible();
  await activate(action(paymentToolbar, 'pql.toolbar.custom-filter.delete'), isMobile);
  await expect.poll(saved, { timeout: 30_000 }).toBeNull();
  await count(4);
  await expect(row(0)).toBeVisible();
  await expect(row(2)).toBeVisible();
});
