import type { Locator, Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { db } from './fixtures/db';
import { gotoReady, openGroupActorPage } from './fixtures/domains/groups';
import { expect, test } from './fixtures/test';

const voteBar = (page: Page) =>
  page.locator('[data-slot="vote-buttons"][data-presentation="surface"]:visible');
const score = (page: Page) => voteBar(page).locator('[data-slot="vote-score"]');
const upvote = (page: Page) => voteBar(page).getByRole('button', { name: 'Upvote', exact: true });
const downvote = (page: Page) =>
  voteBar(page).getByRole('button', { name: 'Downvote', exact: true });

test('shares an amendment and persists support, changing and withdrawing a vote @nightly @mobile', async ({
  browser,
  context,
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(340_000);
  page.setDefaultNavigationTimeout(65_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });

  const readerActor = e2eRun.actor('amendment-support-reader');
  const reader = await openGroupActorPage(
    browser,
    readerActor,
    isMobile ? { hasTouch: true, isMobile: true, viewport: { width: 320, height: 740 } } : undefined
  );
  reader.page.setDefaultNavigationTimeout(65_000);
  const activate = async (item: Locator) => {
    await expect(item).toBeEnabled({ timeout: 35_000 });
    if (isMobile) await item.tap();
    else await item.press('Enter');
  };
  const route = `/amendment/${seed.amendmentId}`;
  const sql = db();
  const [amendment] = await sql`select title from public.amendment where id=${seed.amendmentId}`;
  const stored = async () => {
    const [counters] =
      await sql`select upvotes,downvotes from public.amendment where id=${seed.amendmentId}`;
    const ballots = Array.from(
      await sql`
      select vote from public.amendment_support_vote
      where amendment_id=${seed.amendmentId} and user_id=${readerActor.id}
      order by created_at,id`
    );
    return { counters, ballots };
  };
  const assertStored = (upvotes: number, downvotes: number, ballots: { vote: number }[]) =>
    expect.poll(stored, { timeout: 30_000 }).toEqual({ counters: { upvotes, downvotes }, ballots });

  try {
    await gotoReady(page, route);
    await expect(page.getByRole('heading', { name: amendment.title, exact: true })).toBeVisible({
      timeout: 40_000,
    });
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const share = page.locator('[data-action-id="amendments.wiki.open.share"]');
    await activate(share);
    const menu = page.getByRole('menu');
    const url = new URL(route, page.url()).href;
    await expect(menu.getByRole('textbox', { name: 'Copy link', exact: true })).toHaveValue(url);
    await activate(
      menu.locator('[data-action-id="shared.share-button-view.activate.handle-copy-url"]')
    );
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(url);
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(share).toBeFocused();

    await gotoReady(reader.page, url);
    await expect(
      reader.page.getByRole('heading', { name: amendment.title, exact: true })
    ).toBeVisible({
      timeout: 40_000,
    });
    await expect(score(page)).toHaveText('0');
    await expect(score(reader.page)).toHaveText('0');
    await expect(upvote(reader.page)).toHaveAttribute('aria-pressed', 'false');
    await activate(upvote(reader.page));
    await assertStored(1, 0, [{ vote: 1 }]);
    await expect(score(page)).toHaveText('1', { timeout: 35_000 });
    await expect(upvote(reader.page)).toHaveAttribute('aria-pressed', 'true');

    const changeVote = downvote(reader.page);
    await expect(changeVote).toBeEnabled();
    await activate(changeVote);
    await assertStored(0, 1, [{ vote: -1 }]);
    await expect(score(page)).toHaveText('-1', { timeout: 35_000 });
    await gotoReady(reader.page, route);
    await expect(score(reader.page)).toHaveText('-1', { timeout: 35_000 });
    await expect(upvote(reader.page)).toHaveAttribute('aria-pressed', 'false');
    await expect(downvote(reader.page)).toHaveAttribute('aria-pressed', 'true');

    await activate(downvote(reader.page));
    await assertStored(0, 0, []);
    await expect(score(page)).toHaveText('0', { timeout: 35_000 });
    await gotoReady(reader.page, route);
    await expect(score(reader.page)).toHaveText('0', { timeout: 35_000 });
    await expect(downvote(reader.page)).toHaveAttribute('aria-pressed', 'false');

    const secondTab = await reader.page.context().newPage();
    secondTab.setDefaultNavigationTimeout(65_000);
    try {
      await gotoReady(secondTab, route);
      await expect(upvote(secondTab)).toHaveAttribute('aria-pressed', 'false', { timeout: 35_000 });
      await Promise.all([activate(upvote(reader.page)), activate(upvote(secondTab))]);
      await expect(upvote(reader.page)).toHaveAttribute('aria-pressed', 'true', {
        timeout: 35_000,
      });
      await expect(upvote(secondTab)).toHaveAttribute('aria-pressed', 'true', { timeout: 35_000 });
      await expect(score(secondTab)).toHaveText('1', { timeout: 35_000 });
      await assertStored(1, 0, [{ vote: 1 }]);
      await expect(score(page)).toHaveText('1', { timeout: 35_000 });
    } finally {
      await secondTab.close();
    }
  } finally {
    await reader.close();
  }
});

test('ordinary readers see the same total once both have voted on an amendment @nightly @mobile', async ({
  browser,
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(300_000);
  page.setDefaultNavigationTimeout(65_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });

  const secondActor = e2eRun.actor('amendment-second-support-reader');
  const reader = await openGroupActorPage(
    browser,
    secondActor,
    isMobile ? { hasTouch: true, isMobile: true, viewport: { width: 320, height: 740 } } : undefined
  );
  reader.page.setDefaultNavigationTimeout(65_000);
  const activate = (item: Locator) => (isMobile ? item.tap() : item.press('Enter'));
  const route = `/amendment/${seed.amendmentId}`;
  const sql = db();
  const totals = async () =>
    (await sql`select upvotes,downvotes from public.amendment where id=${seed.amendmentId}`)[0];
  try {
    await gotoReady(reader.page, route);
    await expect(score(reader.page)).toHaveText('0', { timeout: 40_000 });
    await gotoReady(page, route);
    await expect(score(page)).toHaveText('0', { timeout: 40_000 });
    await activate(upvote(page));
    await expect.poll(totals, { timeout: 30_000 }).toEqual({ upvotes: 1, downvotes: 0 });
    await expect(score(reader.page)).toHaveText('1', { timeout: 35_000 });

    await activate(downvote(reader.page));
    await expect.poll(totals, { timeout: 30_000 }).toEqual({ upvotes: 1, downvotes: 1 });
    await expect(score(page)).toHaveText('0', { timeout: 35_000 });
    await expect(score(reader.page)).toHaveText('0', { timeout: 35_000 });
    await expect(downvote(reader.page)).toHaveAttribute('aria-pressed', 'true');

    await gotoReady(reader.page, route);
    await expect(score(reader.page)).toHaveText('0', { timeout: 35_000 });
    await expect(downvote(reader.page)).toHaveAttribute('aria-pressed', 'true', {
      timeout: 35_000,
    });
    await activate(downvote(reader.page));
    await expect.poll(totals, { timeout: 30_000 }).toEqual({ upvotes: 1, downvotes: 0 });
    await expect(score(page)).toHaveText('1', { timeout: 35_000 });
    await expect(score(reader.page)).toHaveText('1', { timeout: 35_000 });
  } finally {
    await reader.close();
  }
});

test('withdrawing the latest vote removes older ballots for the same amendment @nightly @mobile', async ({
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(180_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const sql = db();
  await sql.begin(async tx => {
    await tx`insert into public.amendment_support_vote(id,amendment_id,user_id,vote,created_at)
      values (${randomUUID()},${seed.amendmentId},${seed.userId},-1,now()-interval '1 minute'),
             (${randomUUID()},${seed.amendmentId},${seed.userId},1,now())`;
    await tx`update public.amendment set upvotes=1,downvotes=0 where id=${seed.amendmentId}`;
  });
  const route = `/amendment/${seed.amendmentId}`;
  await gotoReady(page, route);
  const support = upvote(page);
  await expect(support).toHaveAttribute('aria-pressed', 'true', { timeout: 35_000 });
  await expect(score(page)).toHaveText('1');
  if (isMobile) await support.tap();
  else await support.press('Enter');
  await expect
    .poll(
      async () =>
        Array.from(
          await sql`
          select vote from public.amendment_support_vote
          where amendment_id=${seed.amendmentId} and user_id=${seed.userId}`
        ),
      { timeout: 30_000 }
    )
    .toEqual([]);
  await gotoReady(page, route);
  await expect(score(page)).toHaveText('0', { timeout: 35_000 });
  await expect(support).toHaveAttribute('aria-pressed', 'false');
});
