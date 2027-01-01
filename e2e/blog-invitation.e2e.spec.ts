import { randomUUID } from 'node:crypto';
import type { Locator } from '@playwright/test';
import { expect, test } from './fixtures/test';
import { removeActorAuthState } from './fixtures/auth';
import { db } from './fixtures/db';
import { waitForAppReady } from './fixtures/readiness';
import { gotoReady, openGroupActorPage } from './fixtures/domains/groups';
import {
  authenticateGovernanceActor,
  governanceActors,
  governanceEntityId,
} from './fixtures/domains/governance';

test('an invited blogger needs blogs:view to discover and open a private blog @pr', async ({
  browser,
  e2eRun,
  seed,
}) => {
  const sql = db();
  const actors = governanceActors(e2eRun);
  const invitedReader = await authenticateGovernanceActor(browser, actors, 'collaborator');
  const blogId = governanceEntityId(e2eRun, 'private-blog');
  const ownerBloggerId = governanceEntityId(e2eRun, 'private-blog-owner');
  const readerBloggerId = governanceEntityId(e2eRun, 'private-blog-reader');
  const readerRoleId = governanceEntityId(e2eRun, 'private-blog-reader-role');
  const viewRightId = governanceEntityId(e2eRun, 'private-blog-view-right');
  const title = `${e2eRun.prefix} private blog`;

  await sql`
    insert into public.blog (id, title, visibility, created_at, updated_at)
    values (${blogId}::uuid, ${title}, 'private', now(), now());

    insert into public.role (
      id, name, scope, blog_id, assignment_mode, visibility, created_at
    ) values (
      ${readerRoleId}::uuid, ${`${e2eRun.prefix} Blog reader`}, 'blog',
      ${blogId}::uuid, 'assigned', 'public', now()
    );

    insert into public.action_right (id, resource, action, role_id, blog_id, created_at)
    values (
      ${viewRightId}::uuid, 'blogs', 'view', ${readerRoleId}::uuid, ${blogId}::uuid, now()
    );

    insert into public.blog_blogger (
      id, blog_id, user_id, role_id, status, visibility, created_at
    ) values
      (
        ${ownerBloggerId}::uuid, ${blogId}::uuid, ${seed.userId}::uuid,
        null, 'owner', 'public', now()
      ),
      (
        ${readerBloggerId}::uuid, ${blogId}::uuid, ${invitedReader.id}::uuid,
        ${readerRoleId}::uuid, 'invited', 'public', now()
      );
  `;

  const readerContext = await browser.newContext({ storageState: invitedReader.storageStatePath });
  try {
    const readerPage = await readerContext.newPage();
    await readerPage.goto(`/blog/${blogId}`);
    await waitForAppReady(readerPage);
    await expect(readerPage.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await expect(readerPage.locator('[data-entity-visibility="private"]')).toHaveCount(1);

    await sql`delete from public.action_right where id = ${viewRightId}::uuid`;
    const revokedAccess = await sql`
      select
        (
          select count(*)::int
          from public.action_right
          where role_id = ${readerRoleId}::uuid
            and blog_id = ${blogId}::uuid
            and resource = 'blogs'
            and public.permission_action_implies_view(action)
        ) as view_right_count,
        exists (
          select 1
          from public.search_document_blog_discovery_acl_users(${blogId}::uuid)
          where user_id = ${invitedReader.id}::uuid
        ) as can_discover
    `;
    expect(revokedAccess[0]).toMatchObject({ view_right_count: 0, can_discover: false });
  } finally {
    await readerContext.close();
    await removeActorAuthState(invitedReader);
  }
});

test('sends and accepts a group blog writing invitation and declines an unrelated invitation @nightly @mobile', async ({
  browser,
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(300_000);
  const invitee = e2eRun.actor('invited-writer');
  const writer = await openGroupActorPage(
    browser,
    invitee,
    isMobile ? { hasTouch: true, isMobile: true, viewport: { width: 320, height: 740 } } : undefined
  );
  writer.page.setDefaultNavigationTimeout(65_000);
  page.setDefaultNavigationTimeout(65_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const activate = (item: Locator) => (isMobile ? item.tap() : item.press('Enter'));
  const sql = db();
  const blogId = governanceEntityId(e2eRun, 'group-blog-invitation');
  const declinedBlog = governanceEntityId(e2eRun, 'declined-blog');
  const declinedInvitation = governanceEntityId(e2eRun, 'declined-blog-invitation');
  const ownerRole = randomUUID();
  const writerRole = randomUUID();
  const readerRole = randomUUID();
  const ownerEntry = governanceEntityId(e2eRun, 'group-blog-owner');
  const otherOwnerEntry = governanceEntityId(e2eRun, 'declined-blog-owner');
  const title = `${e2eRun.prefix} Invitation to write`;
  const declinedTitle = `${e2eRun.prefix} Unrelated invitation`;
  const article = 'The invited writer added this report for the group.';
  const memberships = `/user/${invitee.id}/memberships?tab=blogs`;
  const groupBlogPath = `/group/${seed.groupId}/blog/${blogId}`;

  try {
    await sql.begin(async tx => {
      await tx`insert into public.blog(id,title,group_id,visibility,content)
        values (${blogId},${title},${seed.groupId},'private','[]'::jsonb),
               (${declinedBlog},${declinedTitle},null,'private','[]'::jsonb)`;
      await tx`insert into public.role(id,name,scope,blog_id,assignment_mode,visibility)
        values (${ownerRole},'Owner','blog',${blogId},'assigned','public'),
               (${writerRole},'Writer','blog',${blogId},'assigned','public'),
               (${readerRole},'Reader','blog',${declinedBlog},'assigned','public')`;
      await tx`insert into public.action_right(resource,action,role_id,blog_id)
        values ('blogs','manage',${ownerRole},${blogId}), ('blogBloggers','manage',${ownerRole},${blogId}),
               ('blogs','view',${writerRole},${blogId}), ('blogs','update',${writerRole},${blogId}),
               ('blogs','view',${readerRole},${declinedBlog})`;
      await tx`insert into public.blog_blogger(id,blog_id,user_id,role_id,status,visibility)
        values (${ownerEntry},${blogId},${seed.userId},${ownerRole},'owner','public'),
               (${otherOwnerEntry},${declinedBlog},${seed.userId},null,'owner','public'),
               (${declinedInvitation},${declinedBlog},${invitee.id},${readerRole},'invited','public')`;
    });

    const [inviteeProfile] = await sql`select handle from public."user" where id=${invitee.id}`;
    const handle = inviteeProfile?.handle;
    expect(handle).toBeTruthy();
    await gotoReady(page, `${groupBlogPath}/editor`);
    const inviteAction = '[data-action-id="editor.collaborator-invite.open"]';
    await activate(page.locator(inviteAction));
    const dialog = page.getByRole('dialog');
    const search = dialog.getByRole('combobox');
    await search.fill(handle);
    const person = dialog
      .locator('[data-action-id="editor.collaborator-invite.user.toggle"]')
      .filter({ hasText: `@${handle}` });
    await expect(person).toBeVisible({ timeout: 35_000 });
    if (isMobile) await person.tap();
    else await search.press('Enter');
    await activate(dialog.locator('[data-action-id="editor.collaborator-invite.submit"]'));
    await expect(dialog).toBeHidden({ timeout: 30_000 });
    const getWriterEntry = async () =>
      Array.from(
        await sql`
        select status,role_id from public.blog_blogger where blog_id=${blogId} and user_id=${invitee.id}`
      );
    expect(await getWriterEntry()).toEqual([{ status: 'invited', role_id: writerRole }]);

    await gotoReady(writer.page, `${groupBlogPath}/editor`);
    await expect(
      writer.page.locator('[data-action-id="auth.access-denied.history.back"]')
    ).toBeVisible({ timeout: 40_000 });
    await gotoReady(writer.page, memberships);
    const invitationRow = writer.page.getByRole('row').filter({ hasText: title });
    const declinedRow = writer.page.getByRole('row').filter({ hasText: declinedTitle });
    const decline = declinedRow.locator('[data-action-id="users.invitation.decline"]');
    await expect(decline).toBeVisible({ timeout: 40_000 });
    await activate(decline);
    await expect
      .poll(
        async () =>
          Array.from(await sql`select id from public.blog_blogger where id=${declinedInvitation}`),
        { timeout: 25_000 }
      )
      .toEqual([]);
    await expect(declinedRow).toBeHidden({ timeout: 35_000 });

    const accept = invitationRow.locator('[data-action-id="users.invitation.accept"]');
    await activate(accept);
    await expect
      .poll(getWriterEntry, { timeout: 25_000 })
      .toEqual([{ status: 'writer', role_id: writerRole }]);
    await expect(accept).toHaveCount(0, { timeout: 35_000 });
    const openBlog = writer.page.getByRole('link', { name: title, exact: true });
    await expect(openBlog).toBeVisible({ timeout: 35_000 });
    await activate(openBlog);
    await expect(writer.page).toHaveURL(url => url.pathname.replace(/\/$/, '') === groupBlogPath, {
      timeout: 40_000,
    });
    const write = writer.page.locator('[data-action-id="blogs.detail.start-writing"]');
    await expect(write).toHaveAttribute('href', `${groupBlogPath}/editor`, { timeout: 40_000 });
    await activate(write);
    const editor = writer.page.locator('[data-slate-editor="true"]');
    await expect(editor).toBeEditable({ timeout: 40_000 });
    await expect(writer.page.locator(inviteAction)).toHaveCount(0);
    await editor.fill(article);
    await expect
      .poll(
        async () => {
          const [blog] = await sql`select content from public.blog where id=${blogId}`;
          return JSON.stringify(blog?.content);
        },
        { timeout: 25_000 }
      )
      .toContain(article);

    await gotoReady(page, groupBlogPath);
    await expect(page.getByText(article, { exact: true })).toBeVisible({ timeout: 40_000 });
    await gotoReady(writer.page, memberships);
    await expect(writer.page.getByRole('link', { name: declinedTitle, exact: true })).toHaveCount(
      0
    );
    await expect(writer.page.getByRole('link', { name: title, exact: true })).toBeVisible({
      timeout: 40_000,
    });
    await expect(writer.page.locator('[data-action-id="users.invitation.accept"]')).toHaveCount(0);
  } finally {
    await writer.close();
    await sql`delete from public.blog where id in (${blogId},${declinedBlog}) and title in (${title},${declinedTitle})`;
    await sql`delete from public.role where scope='blog' and id in (${ownerRole},${writerRole},${readerRole})`;
  }
});
