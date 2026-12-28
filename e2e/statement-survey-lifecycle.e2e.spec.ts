import type { Locator, Page } from '@playwright/test';
import { db } from './fixtures/db';
import { governanceEntityId } from './fixtures/domains/governance';
import { gotoReady, openGroupActorPage } from './fixtures/domains/groups';
import { expect, test } from './fixtures/test';

const action = (page: Page | Locator, id: string) =>
  page.locator(`[data-action-id="statements.detail.${id}"]`);

for (const scenario of ['headline edit', 'cancelled removal'] as const) {
  test(`preserves the poll and its votes after a ${scenario} @nightly @mobile`, async ({
    e2eRun,
    isMobile,
    page,
    seed,
  }) => {
    test.setTimeout(245_000);
    page.setDefaultNavigationTimeout(65_000);
    if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
    const activate = (item: Locator) => (isMobile ? item.tap() : item.press('Enter'));
    const statement = governanceEntityId(e2eRun, 'edit-survey-statement');
    const survey = governanceEntityId(e2eRun, 'edit-survey-poll');
    const morning = governanceEntityId(e2eRun, 'edit-survey-morning');
    const afternoon = governanceEntityId(e2eRun, 'edit-survey-afternoon');
    const vote = governanceEntityId(e2eRun, 'edit-survey-vote');
    const question = 'Which meeting time works?';
    const title = `${e2eRun.prefix} Meeting schedule`;
    const path = `/statement/${statement}`;
    const sql = db();
    const stored = async () => ({
      polls: Array.from(
        await sql`select id,question,ends_at from public.statement_survey
        where statement_id=${statement} order by id`
      ),
      options: Array.from(
        await sql`select o.id,o.label from public.statement_survey_option o
        join public.statement_survey s on s.id=o.survey_id
        where s.statement_id=${statement} order by o.position`
      ),
      votes: Array.from(
        await sql`select v.id,v.user_id,v.option_id from public.statement_survey_vote v
        join public.statement_survey_option o on o.id=v.option_id
        join public.statement_survey s on s.id=o.survey_id where s.statement_id=${statement}`
      ),
    });
    await sql.begin(async tx => {
      await tx`insert into public.statement(id,user_id,title,text,visibility)
        values(${statement},${seed.userId},${title},'Help choose a meeting time','public')`;
      await tx`insert into public.statement_survey(id,statement_id,question,ends_at)
        values(${survey},${statement},${question},now()+interval '12 hours')`;
      await tx`insert into public.statement_survey_option(id,survey_id,label,position)
        values(${morning},${survey},'Morning',0),(${afternoon},${survey},'Afternoon',1)`;
      await tx`insert into public.statement_survey_vote(id,option_id,user_id)
        values(${vote},${morning},${seed.extraUserId})`;
    });

    try {
      const original = await stored();
      expect(original.votes).toEqual([{ id: vote, user_id: seed.extraUserId, option_id: morning }]);
      await gotoReady(page, path);
      await expect(page.getByText(question, { exact: true })).toBeVisible({ timeout: 40_000 });
      await activate(action(page, 'edit.open'));
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      if (scenario === 'headline edit') {
        await dialog.getByRole('textbox', { name: 'Headline' }).fill(`${title} updated`);
        await activate(action(dialog, 'edit.save'));
        await expect
          .poll(
            async () => {
              const [row] = await sql`select title from public.statement where id=${statement}`;
              return row?.title;
            },
            { timeout: 20_000 }
          )
          .toBe(`${title} updated`);
      } else {
        await activate(action(dialog, 'survey.remove'));
        await activate(action(dialog, 'edit.cancel'));
      }
      await expect(dialog).toBeHidden();
      await gotoReady(page, path);
      await expect(page.getByText(question, { exact: true })).toBeVisible({ timeout: 35_000 });
      expect(await stored()).toEqual(original);

      if (scenario === 'cancelled removal') {
        await activate(action(page, 'edit.open'));
        await activate(action(dialog, 'survey.remove'));
        await expect(dialog.getByRole('status')).toContainText('when you save');
        await activate(dialog.getByRole('button', { name: 'Keep survey', exact: true }));
        await expect(dialog.getByPlaceholder('Survey question')).toHaveValue(question);
        await activate(action(dialog, 'survey.remove'));
        await activate(action(dialog, 'edit.save'));
        await expect(dialog).toBeHidden();
        await expect
          .poll(stored, { timeout: 20_000 })
          .toEqual({ polls: [], options: [], votes: [] });
        await expect(page.getByText(question, { exact: true })).toBeHidden();
      } else {
        await activate(action(page, 'edit.open'));
        await dialog.getByRole('spinbutton', { name: 'New duration in hours from now' }).fill('48');
        await activate(action(dialog, 'edit.save'));
        await expect(dialog).toBeHidden({ timeout: 35_000 });
        const extended = await stored();
        expect(extended.polls).toEqual([{ ...original.polls[0], ends_at: expect.any(Date) }]);
        expect(extended.options).toEqual(original.options);
        expect(extended.votes).toEqual(original.votes);
        expect(new Date(extended.polls[0].ends_at).getTime()).toBeGreaterThan(
          Date.now() + 47 * 3_600_000
        );

        await activate(action(page, 'edit.open'));
        await dialog.getByPlaceholder('Survey question').fill('Which day works?');
        await expect(dialog.getByRole('status')).toContainText('clear existing votes');
        await activate(action(dialog, 'edit.save'));
        await expect(dialog).toBeHidden({ timeout: 35_000 });
        await expect(page.getByText('Which day works?', { exact: true })).toBeVisible();
        const replaced = await stored();
        expect(replaced.polls).toEqual([
          {
            id: expect.any(String),
            question: 'Which day works?',
            ends_at: extended.polls[0].ends_at,
          },
        ]);
        expect(replaced.polls[0].id).not.toBe(survey);
        expect(replaced.options.map(option => option.label)).toEqual(['Morning', 'Afternoon']);
        expect(replaced.votes).toEqual([]);
      }
    } finally {
      await sql`delete from public.statement where id=${statement} and user_id=${seed.userId}`;
    }
  });
}

test('votes, changes a choice and retracts it while another session sees the result @nightly @mobile', async ({
  browser,
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(225_000);
  page.setDefaultNavigationTimeout(65_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const author = e2eRun.actor('survey-observer');
  const statement = governanceEntityId(e2eRun, 'vote-survey-statement');
  const survey = governanceEntityId(e2eRun, 'vote-survey-poll');
  const morning = governanceEntityId(e2eRun, 'vote-survey-morning');
  const afternoon = governanceEntityId(e2eRun, 'vote-survey-afternoon');
  const question = 'Which meeting time works?';
  const path = `/statement/${statement}`;
  const sql = db();
  const observer = await openGroupActorPage(browser, author);
  const activate = async (item: Locator) => {
    await expect(item).toBeEnabled({ timeout: 25_000 });
    await (isMobile ? item.tap() : item.press('Enter'));
  };
  const vote = page.locator('[data-action-id="statements.survey.option.vote"]');
  const change = page.locator('[data-action-id="statements.survey.option.change"]');
  const retract = page.locator('[data-action-id="statements.survey.vote.retract"]');
  const stored = async () =>
    Array.from(
      await sql`select v.id, v.option_id from public.statement_survey_vote v
    join public.statement_survey_option o on o.id=v.option_id
    where o.survey_id=${survey} and v.user_id=${seed.userId}`
    );

  try {
    await sql.begin(async tx => {
      await tx`insert into public.statement(id,user_id,title,text,visibility)
        values(${statement},${author.id},${`${e2eRun.prefix} Meeting poll`},'Choose a time','public')`;
      await tx`insert into public.statement_survey(id,statement_id,question,ends_at)
        values(${survey},${statement},${question},now()+interval '1 hour')`;
      await tx`insert into public.statement_survey_option(id,survey_id,label,position)
        values(${morning},${survey},'Morning',0),(${afternoon},${survey},'Afternoon',1)`;
    });
    await gotoReady(observer.page, path);
    await expect(observer.page.getByText(question, { exact: true })).toBeVisible({
      timeout: 35_000,
    });
    await gotoReady(page, path);
    await expect(vote).toHaveCount(2, { timeout: 35_000 });
    await activate(vote.filter({ hasText: 'Morning' }));
    await expect
      .poll(stored, { timeout: 25_000 })
      .toEqual([{ id: expect.any(String), option_id: morning }]);
    const [originalVote] = await stored();
    await expect(observer.page.getByText(/^1 vote$/)).toBeVisible({ timeout: 30_000 });
    await activate(change.filter({ hasText: 'Afternoon' }));
    await expect
      .poll(stored, { timeout: 25_000 })
      .toEqual([{ id: originalVote.id, option_id: afternoon }]);
    const optionCounts = await sql`select label, vote_count from public.statement_survey_option
      where survey_id=${survey} order by position`;
    expect(Array.from(optionCounts)).toEqual([
      { label: 'Morning', vote_count: 0 },
      { label: 'Afternoon', vote_count: 1 },
    ]);
    await gotoReady(page, path);
    await expect(change.filter({ hasText: 'Morning' })).toBeVisible({ timeout: 35_000 });
    await expect(change.filter({ hasText: 'Afternoon' })).toHaveCount(0);
    await activate(retract);
    await expect.poll(stored, { timeout: 25_000 }).toEqual([]);
    await expect(observer.page.getByText(/^0 votes$/)).toBeVisible({ timeout: 30_000 });
    await expect(vote).toHaveCount(2);

    await sql`update public.statement_survey set ends_at=now()+interval '22 seconds' where id=${survey}`;
    await expect(page.getByText('Ends in 0m', { exact: true })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('Expired', { exact: true })).toBeVisible({ timeout: 35_000 });
    await expect(vote).toHaveCount(0);
    await expect(change).toHaveCount(0);
    await expect(retract).toHaveCount(0);
  } finally {
    await observer.close();
    await sql`delete from public.statement where id=${statement} and user_id=${author.id}`;
  }
});
