import type { Locator, Page } from '@playwright/test';
import { CreateFlowPage } from './fixtures/create-flow-page';
import { db } from './fixtures/db';
import { governanceEntityId } from './fixtures/domains/governance';
import { gotoReady, openGroupActorPage, seedActiveMembership } from './fixtures/domains/groups';
import { expect, test } from './fixtures/test';

const groupAction = (page: Page, action: string) =>
  page.locator(`[data-action-id="content.blogs-and-statements.blog.${action}"]`);

test('publishes in a group and lets a blog manager edit and delete the post while a reader cannot @nightly @mobile', async ({
  browser,
  createFlowPage,
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(360_000);
  page.setDefaultNavigationTimeout(65_000);
  const viewport = { width: 320, height: 740 };
  if (isMobile) await page.setViewportSize(viewport);
  const activate = (item: Locator) => (isMobile ? item.tap() : item.press('Enter'));
  const device = isMobile ? { hasTouch: true, isMobile: true, viewport } : undefined;
  const managerActor = e2eRun.actor('group-blog-manager');
  const readerActor = e2eRun.actor('group-blog-reader');
  const title = `${e2eRun.prefix} Assembly coverage`;
  const revisedTitle = `${title} revised`;
  const article = 'The assembly agreed on the next meeting date.';
  const groupRoot = `/group/${seed.groupId}`;
  const collectionUrl = `${groupRoot}/blogs-and-statements`;
  const accessDenied = '[data-action-id="auth.access-denied.history.back"]';
  const editor = '[data-slate-editor="true"]';
  const role = governanceEntityId(e2eRun, 'group-blog-manager-role');
  const right = governanceEntityId(e2eRun, 'group-blog-manager-right');
  const assignment = governanceEntityId(e2eRun, 'group-blog-manager-assignment');
  const sql = db();
  const reader = await openGroupActorPage(browser, readerActor, device);
  const manager = await openGroupActorPage(browser, managerActor, device);
  for (const actor of [manager, reader]) actor.page.setDefaultNavigationTimeout(65_000);

  try {
    const membership = await seedActiveMembership(e2eRun.prefix, seed.groupId, managerActor.id);
    await seedActiveMembership(e2eRun.prefix, seed.groupId, readerActor.id);
    await sql.begin(async tx => {
      await tx`insert into public.role(id,name,scope,group_id,assignment_mode,visibility,created_at)
        values(${role},'Blog manager','group',${seed.groupId},'assigned','public',now())`;
      await tx`insert into public.action_right(id,resource,action,role_id,group_id,created_at)
        values(${right},'blogs','manage',${role},${seed.groupId},now())`;
      await tx`insert into public.group_membership_role(id,group_membership_id,role_id,created_at)
        values(${assignment},${membership},${role},now())`;
    });

    await gotoReady(page, collectionUrl);
    const create = groupAction(page, 'create');
    await expect(create).toHaveAttribute('href', `/create/blog-entry?groupId=${seed.groupId}`, {
      timeout: 40_000,
    });
    await activate(create);
    await expect(page).toHaveURL(url => url.searchParams.get('groupId') === seed.groupId);
    await expect(page.locator('[data-create-flow="blog"]')).toBeVisible({ timeout: 40_000 });
    await createFlowPage.setFormStyle('one_page');
    await createFlowPage.form.fillText('title', title);
    await createFlowPage.submitAndWaitReady();
    const created = page.locator('[data-create-action="navigate-created-target"]:visible');
    const detailUrl = await created.getAttribute('href');
    expect(detailUrl).toMatch(new RegExp(`^${groupRoot}/blog/[a-f0-9-]{36}$`));
    const blogId = detailUrl!.split('/').at(-1)!;
    e2eRun.registerEntityId(blogId);
    const stored = async () => {
      const [blog] =
        await sql`select id,title,group_id,visibility,content from public.blog where id=${blogId}`;
      return blog;
    };
    await expect
      .poll(stored, { timeout: 25_000 })
      .toMatchObject({ title, group_id: seed.groupId, visibility: 'public' });
    await activate(created);
    await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible({
      timeout: 40_000,
    });

    await gotoReady(reader.page, collectionUrl);
    await expect(reader.page.getByText(title, { exact: true })).toBeVisible({ timeout: 40_000 });
    await expect(groupAction(reader.page, 'create')).toHaveCount(0);
    await expect(groupAction(reader.page, 'edit')).toHaveCount(0);
    await expect(groupAction(reader.page, 'delete')).toHaveCount(0);
    const readerCreate = new CreateFlowPage(reader.page);
    await readerCreate.goto(`/create/blog-entry?groupId=${seed.groupId}`);
    await readerCreate.form.fillText('title', `${title} reader draft`);
    await expect(
      reader.page
        .getByText('You do not have permission to create blogs for the selected group.')
        .filter({ visible: true })
    ).not.toHaveCount(0, { timeout: 35_000 });
    await activate(reader.page.locator('[data-create-action="submit"]:visible'));
    await expect(reader.page.locator('[data-create-action="navigate-created-target"]')).toHaveCount(
      0
    );
    await expect(reader.page).toHaveURL(url => url.pathname === '/create/blog-entry');
    expect(
      await sql`select id from public.blog where group_id=${seed.groupId} and title=${`${title} reader draft`}`
    ).toHaveLength(0);
    await gotoReady(reader.page, `${detailUrl}/editor`);
    await expect(reader.page.locator(accessDenied)).toBeVisible({ timeout: 40_000 });
    await expect(reader.page.locator(editor)).toHaveCount(0);
    await gotoReady(reader.page, `${detailUrl}/edit`);
    await expect(reader.page.locator(accessDenied)).toBeVisible({ timeout: 40_000 });
    await gotoReady(reader.page, detailUrl!);
    await expect(reader.page.getByRole('heading', { name: title, exact: true })).toBeVisible({
      timeout: 40_000,
    });

    await gotoReady(manager.page, collectionUrl);
    const edit = groupAction(manager.page, 'edit');
    await expect(edit).toHaveAttribute('href', `${detailUrl}/editor`, { timeout: 40_000 });
    await activate(edit);
    const content = manager.page.locator(editor);
    await expect(content).toBeEditable({ timeout: 40_000 });
    await content.fill(article);
    await expect
      .poll(async () => JSON.stringify((await stored())?.content), { timeout: 35_000 })
      .toContain(article);
    await expect(reader.page.getByText(article, { exact: true })).toBeVisible({ timeout: 40_000 });

    const settingsUrl = `${detailUrl}/edit`;
    const settings = manager.page.locator(`a[href="${settingsUrl}"]:visible`);
    await expect(settings).not.toHaveCount(0, { timeout: 35_000 });
    await gotoReady(manager.page, settingsUrl);
    const titleField = manager.page.locator('input#title');
    await expect(titleField).toHaveValue(title, { timeout: 40_000 });
    await titleField.fill(revisedTitle);
    await activate(manager.page.locator('[data-action-id="blogs.edit.save"]:visible'));
    await expect.poll(stored, { timeout: 25_000 }).toMatchObject({ title: revisedTitle });
    await gotoReady(reader.page, detailUrl!);
    await expect(reader.page.getByRole('heading', { name: revisedTitle, exact: true })).toBeVisible(
      { timeout: 40_000 }
    );
    await expect(reader.page.getByText(article, { exact: true })).toBeVisible();
    await expect(reader.page.locator('[data-action-id="blogs.detail.edit"]')).toHaveCount(0);
    await expect(manager.page.locator('[data-action-id="blogs.detail.edit"]')).toBeVisible({
      timeout: 35_000,
    });

    await gotoReady(manager.page, collectionUrl);
    const remove = groupAction(manager.page, 'delete');
    await expect(remove).toBeVisible({ timeout: 40_000 });
    manager.page.once('dialog', dialog => dialog.dismiss());
    await activate(remove);
    expect(await stored()).toMatchObject({ title: revisedTitle });
    manager.page.once('dialog', dialog => dialog.accept());
    await activate(remove);
    await expect.poll(stored, { timeout: 25_000 }).toBeUndefined();
    await expect(manager.page.getByText(revisedTitle, { exact: true })).toBeHidden({
      timeout: 35_000,
    });
    await gotoReady(reader.page, collectionUrl);
    await expect(reader.page.getByText(revisedTitle, { exact: true })).toHaveCount(0);
  } finally {
    await manager.close();
    await reader.close();
    await sql`delete from public.blog where group_id=${seed.groupId} and title in (${title},${revisedTitle})`;
  }
});
