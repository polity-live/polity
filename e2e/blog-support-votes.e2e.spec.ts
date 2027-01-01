import type { Locator, Page } from '@playwright/test';
import { db } from './fixtures/db';
import { governanceEntityId } from './fixtures/domains/governance';
import { gotoReady, openGroupActorPage } from './fixtures/domains/groups';
import { expect, test } from './fixtures/test';

const voteBar = (page: Page) => page.locator('main [data-slot="vote-buttons"]:visible');
const score = (page: Page) => voteBar(page).locator('[data-slot="vote-score"]');

test('a reader can vote, switch and retract while the author sees the stored score @nightly @mobile', async ({
  browser,
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(340_000);
  page.setDefaultNavigationTimeout(65_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const blogId = governanceEntityId(e2eRun, 'blog-support-score');
  const bloggerId = governanceEntityId(e2eRun, 'blog-support-author');
  const author = e2eRun.actor('blog-vote-author');
  const title = `${e2eRun.prefix} Assembly recap`;
  const route = `/user/${author.id}/blog/${blogId}`;
  const sql = db();
  const observer = await openGroupActorPage(browser, author);
  observer.page.setDefaultNavigationTimeout(65_000);
  const activate = async (item: Locator) => {
    await expect(item).toBeEnabled({ timeout: 35_000 });
    if (isMobile) await item.tap();
    else await item.press('Enter');
  };
  const upvote = voteBar(page).getByRole('button', { name: 'Upvote', exact: true });
  const downvote = voteBar(page).getByRole('button', { name: 'Downvote', exact: true });

  try {
    await sql.begin(async tx => {
      await tx`insert into public.blog(id,title,visibility,content,upvotes,downvotes,supporter_count)
        values(${blogId},${title},'public','[]'::jsonb,0,0,0)`;
      await tx`insert into public.blog_blogger(id,blog_id,user_id,status)
        values(${bloggerId},${blogId},${author.id},'owner')`;
    });
    const stored = async () => {
      const [row] =
        await sql`select upvotes,downvotes,supporter_count,like_count from public.blog where id=${blogId}`;
      const ballots = Array.from(
        await sql`select vote from public.blog_support_vote
        where blog_id=${blogId} and user_id=${seed.userId} order by created_at,id`
      );
      return { counters: row, ballots };
    };
    await gotoReady(observer.page, route);
    await expect(score(observer.page)).toHaveText('0', { timeout: 40_000 });
    await gotoReady(page, route);
    await expect(score(page)).toHaveText('0', { timeout: 40_000 });
    await expect(upvote).toHaveAttribute('aria-pressed', 'false');
    await activate(upvote);
    await expect
      .poll(async () => (await stored()).ballots, { timeout: 30_000 })
      .toEqual([{ vote: 1 }]);
    await expect.poll(stored, { timeout: 30_000 }).toEqual({
      counters: { upvotes: 1, downvotes: 0, supporter_count: 1, like_count: 1 },
      ballots: [{ vote: 1 }],
    });
    await expect(score(observer.page)).toHaveText('1', { timeout: 35_000 });
    await expect(upvote).toHaveAttribute('aria-pressed', 'true');

    await activate(downvote);
    await expect.poll(stored, { timeout: 30_000 }).toEqual({
      counters: { upvotes: 0, downvotes: 1, supporter_count: 0, like_count: 0 },
      ballots: [{ vote: -1 }],
    });
    await expect(score(observer.page)).toHaveText('-1', { timeout: 35_000 });
    await gotoReady(page, route);
    await expect(score(page)).toHaveText('-1', { timeout: 35_000 });
    await expect(upvote).toHaveAttribute('aria-pressed', 'false');
    await expect(downvote).toHaveAttribute('aria-pressed', 'true');

    await activate(downvote);
    await expect.poll(stored, { timeout: 30_000 }).toEqual({
      counters: { upvotes: 0, downvotes: 0, supporter_count: 0, like_count: 0 },
      ballots: [],
    });
    await expect(score(observer.page)).toHaveText('0', { timeout: 35_000 });
    await gotoReady(page, route);
    await expect(score(page)).toHaveText('0', { timeout: 35_000 });
    await expect(upvote).toHaveAttribute('aria-pressed', 'false');
    await expect(downvote).toHaveAttribute('aria-pressed', 'false');

    const sameReader = await page.context().newPage();
    sameReader.setDefaultNavigationTimeout(65_000);
    try {
      await gotoReady(sameReader, route);
      const peerUpvote = voteBar(sameReader).getByRole('button', { name: 'Upvote', exact: true });
      await expect(peerUpvote).toHaveAttribute('aria-pressed', 'false', { timeout: 35_000 });
      await Promise.all([activate(upvote), activate(peerUpvote)]);
      await expect(peerUpvote).toHaveAttribute('aria-pressed', 'true', { timeout: 35_000 });
      await expect(peerUpvote).toBeEnabled({ timeout: 35_000 });
      await expect(upvote).toBeEnabled({ timeout: 35_000 });
      await expect.poll(stored, { timeout: 30_000 }).toEqual({
        counters: { upvotes: 1, downvotes: 0, supporter_count: 1, like_count: 1 },
        ballots: [{ vote: 1 }],
      });
      await expect(score(observer.page)).toHaveText('1', { timeout: 35_000 });
    } finally {
      await sameReader.close();
    }
  } finally {
    await observer.close();
    await sql`delete from public.blog where id=${blogId} and title=${title}`;
  }
});

test('clicking the selected upvote retracts it without selecting the downvote @nightly @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(165_000);
  page.setDefaultNavigationTimeout(65_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const blogId = governanceEntityId(e2eRun, 'blog-support-retract');
  const bloggerId = governanceEntityId(e2eRun, 'blog-support-retract-author');
  const ballotId = governanceEntityId(e2eRun, 'blog-support-existing-ballot');
  const olderBallotId = governanceEntityId(e2eRun, 'blog-support-older-ballot');
  const title = `${e2eRun.prefix} Existing blog vote`;
  const sql = db();

  try {
    await sql.begin(async tx => {
      await tx`insert into public.blog(id,title,visibility,content,upvotes,downvotes,supporter_count,like_count)
        values(${blogId},${title},'public','[]'::jsonb,1,0,1,1)`;
      await tx`insert into public.blog_blogger(id,blog_id,user_id,status)
        values(${bloggerId},${blogId},${seed.extraUserId},'owner')`;
      await tx`insert into public.blog_support_vote(id,blog_id,user_id,vote)
        values(${ballotId},${blogId},${seed.userId},1)`;
      await tx`insert into public.blog_support_vote(id,blog_id,user_id,vote,created_at)
        values(${olderBallotId},${blogId},${seed.userId},-1,now()-interval '1 minute')`;
    });
    await gotoReady(page, `/user/${seed.extraUserId}/blog/${blogId}`);
    const upvote = voteBar(page).getByRole('button', { name: 'Upvote', exact: true });
    const downvote = voteBar(page).getByRole('button', { name: 'Downvote', exact: true });
    await expect(upvote).toHaveAttribute('aria-pressed', 'true', { timeout: 40_000 });
    if (isMobile) await upvote.tap();
    else await upvote.press('Enter');
    await expect
      .poll(
        async () =>
          Array.from(
            await sql`select vote from public.blog_support_vote
      where blog_id=${blogId} and user_id=${seed.userId}`
          ),
        { timeout: 25_000 }
      )
      .toEqual([]);
    await expect(score(page)).toHaveText('0', { timeout: 35_000 });
    await expect(upvote).toHaveAttribute('aria-pressed', 'false');
    await expect(downvote).toHaveAttribute('aria-pressed', 'false');
  } finally {
    await sql`delete from public.blog where id=${blogId} and title=${title}`;
  }
});
