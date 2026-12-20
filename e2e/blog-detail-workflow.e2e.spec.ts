import type { Locator } from '@playwright/test';
import { db } from './fixtures/db';
import { governanceEntityId } from './fixtures/domains/governance';
import { gotoReady, openGroupActorPage } from './fixtures/domains/groups';
import { expect, test } from './fixtures/test';

test('shares a public blog, persists subscriptions and reserves editing for its author @nightly @mobile', async ({
  browser,
  context,
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(290_000);
  page.setDefaultNavigationTimeout(65_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const blogId = governanceEntityId(e2eRun, 'public-blog');
  const bloggerId = governanceEntityId(e2eRun, 'public-blog-owner');
  const roleId = governanceEntityId(e2eRun, 'public-blog-owner-role');
  const rightId = governanceEntityId(e2eRun, 'public-blog-owner-right');
  const title = `${e2eRun.prefix} Community blog`;
  const article = 'Topics for our next council meeting';
  const route = `/user/${seed.userId}/blog/${blogId}`;
  const readerActor = e2eRun.actor('public-blog-reader');
  const reader = await openGroupActorPage(
    browser,
    readerActor,
    isMobile ? { hasTouch: true, isMobile: true, viewport: { width: 320, height: 740 } } : undefined
  );
  reader.page.setDefaultNavigationTimeout(65_000);
  const activate = (item: Locator) => (isMobile ? item.tap() : item.press('Enter'));
  const sql = db();
  try {
    await sql.begin(async tx => {
      await tx`insert into public.blog(id,title,visibility,content,created_at,updated_at)
        values(${blogId},${title},'public','[]'::jsonb,now(),now())`;
      await tx`insert into public.role(id,name,scope,blog_id,assignment_mode,visibility,created_at)
        values(${roleId},'Owner','blog',${blogId},'assigned','public',now())`;
      await tx`insert into public.action_right(id,resource,action,role_id,blog_id,created_at)
        values(${rightId},'blogs','manage',${roleId},${blogId},now())`;
      await tx`insert into public.blog_blogger(id,blog_id,user_id,role_id,status,visibility,created_at)
        values(${bloggerId},${blogId},${seed.userId},${roleId},'owner','public',now())`;
    });

    await gotoReady(page, route);
    await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible({
      timeout: 35_000,
    });
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await activate(page.locator('[data-action-id="blogs.detail.share"]'));
    const menu = page.getByRole('menu');
    const copiedUrl = new URL(route, page.url()).href;
    await expect(menu.getByRole('textbox', { name: 'Copy link', exact: true })).toHaveValue(
      copiedUrl
    );
    await activate(
      menu.locator('[data-action-id="shared.share-button-view.activate.handle-copy-url"]')
    );
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(copiedUrl);
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();

    await gotoReady(reader.page, copiedUrl);
    await expect(reader.page.getByRole('heading', { name: title, exact: true })).toBeVisible({
      timeout: 35_000,
    });
    const subscribe = reader.page.locator('[data-action-id="blogs.detail.subscribe"]');
    const storedSubscriptions = async () =>
      await sql`select id from public.subscriber
      where blog_id=${blogId} and subscriber_id=${readerActor.id}`;
    await expect(subscribe).toHaveAccessibleName('Subscribe');
    await activate(subscribe);
    await expect.poll(storedSubscriptions, { timeout: 25_000 }).toHaveLength(1);
    await gotoReady(reader.page, route);
    await expect(subscribe).toHaveAccessibleName('Unsubscribe', { timeout: 35_000 });
    await activate(subscribe);
    await expect.poll(storedSubscriptions, { timeout: 25_000 }).toHaveLength(0);
    await expect(subscribe).toHaveAccessibleName('Subscribe');
    await expect(reader.page.getByRole('link', { name: 'Start Writing', exact: true })).toHaveCount(
      0
    );
    await gotoReady(reader.page, `${route}/editor`);
    await expect(
      reader.page.locator('[data-action-id="auth.access-denied.history.back"]')
    ).toBeVisible({ timeout: 35_000 });
    await expect(reader.page.locator('[data-slate-editor="true"]')).toHaveCount(0);
    await gotoReady(reader.page, route);
    await expect(subscribe).toHaveAccessibleName('Subscribe', { timeout: 35_000 });

    const start = page.getByRole('link', { name: 'Start Writing', exact: true });
    await expect(start).toHaveAttribute('href', `${route}/editor`);
    await activate(start);
    const editor = page.locator('[data-slate-editor="true"]');
    await expect(editor).toBeEditable({ timeout: 35_000 });
    await editor.fill(article);
    await expect
      .poll(
        async () => {
          const [row] = await sql`select content from public.blog where id=${blogId}`;
          return JSON.stringify(row?.content);
        },
        { timeout: 30_000 }
      )
      .toContain(article);
    await expect(reader.page.getByText(article, { exact: true })).toBeVisible({ timeout: 35_000 });
    await gotoReady(reader.page, route);
    await expect(reader.page.getByText(article, { exact: true })).toBeVisible({ timeout: 35_000 });
  } finally {
    await reader.close();
    await sql`delete from public.blog where id=${blogId} and title=${title}`;
  }
});
