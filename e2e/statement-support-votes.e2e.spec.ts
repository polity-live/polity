import type { Locator, Page } from '@playwright/test';
import { db } from './fixtures/db';
import { governanceEntityId } from './fixtures/domains/governance';
import { gotoReady, openGroupActorPage } from './fixtures/domains/groups';
import { expect, test } from './fixtures/test';

const voteBar = (page: Page) => page.locator('main [data-slot="vote-buttons"]:visible');
const score = (page: Page) => voteBar(page).locator('[data-slot="vote-score"]');
const vote = (page: Page, name: 'Upvote' | 'Downvote') =>
  voteBar(page).getByRole('button', { name, exact: true });

test('shares the saved statement score across readers, including a vote switch and withdrawal @nightly @mobile', async ({
  browser,
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(300_000);
  page.setDefaultNavigationTimeout(65_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });

  const author = e2eRun.actor('statement-support-author');
  const statementId = governanceEntityId(e2eRun, 'statement-support');
  const path = `/statement/${statementId}`;
  const sql = db();
  const observer = await openGroupActorPage(
    browser,
    author,
    isMobile ? { hasTouch: true, isMobile: true, viewport: { width: 320, height: 740 } } : undefined
  );
  observer.page.setDefaultNavigationTimeout(65_000);
  const activate = async (item: Locator) => {
    await expect(item).toBeEnabled({ timeout: 35_000 });
    if (isMobile) await item.tap();
    else await item.press('Enter');
  };
  const ballotsFor = async (userId: string) =>
    Array.from(
      await sql`
      select vote from public.statement_support_vote
      where statement_id=${statementId} and user_id=${userId}`
    );
  const assertBallot = (userId: string, value: number | null) =>
    expect
      .poll(() => ballotsFor(userId), { timeout: 30_000 })
      .toEqual(value === null ? [] : [{ vote: value }]);

  try {
    await sql`insert into public.statement(id,user_id,title,text,visibility)
      values (${statementId},${author.id},${`${e2eRun.prefix} Assembly statement`},'Thanks for joining','public')`;
    await gotoReady(observer.page, path);
    await expect(score(observer.page)).toHaveText('0', { timeout: 40_000 });
    await gotoReady(page, path);
    await expect(score(page)).toHaveText('0', { timeout: 40_000 });
    await activate(vote(page, 'Upvote'));
    await assertBallot(seed.userId, 1);
    await expect(score(observer.page)).toHaveText('1', { timeout: 35_000 });
    await expect(vote(observer.page, 'Upvote')).toHaveAttribute('aria-pressed', 'false');

    await activate(vote(observer.page, 'Downvote'));
    await assertBallot(author.id, -1);
    await expect(score(page)).toHaveText('0', { timeout: 35_000 });
    await expect(score(observer.page)).toHaveText('0', { timeout: 35_000 });
    await activate(vote(page, 'Downvote'));
    await assertBallot(seed.userId, -1);
    await expect(score(observer.page)).toHaveText('-2', { timeout: 35_000 });
    await gotoReady(page, path);
    await expect(score(page)).toHaveText('-2', { timeout: 35_000 });
    await expect(vote(page, 'Downvote')).toHaveAttribute('aria-pressed', 'true');

    await activate(vote(page, 'Downvote'));
    await assertBallot(seed.userId, null);
    await assertBallot(author.id, -1);
    await expect(score(observer.page)).toHaveText('-1', { timeout: 35_000 });
    await gotoReady(page, path);
    await expect(score(page)).toHaveText('-1', { timeout: 35_000 });
    await expect(vote(page, 'Downvote')).toHaveAttribute('aria-pressed', 'false');
  } finally {
    await observer.close();
    await sql`delete from public.statement where id=${statementId} and user_id=${author.id}`;
  }
});
