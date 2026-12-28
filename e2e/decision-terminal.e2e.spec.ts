import { expect, test } from './fixtures/test';
import { db } from './fixtures/db';
import {
  E2E_VOTING_PIN,
  fixtureVotingPasswordHash,
  governanceEntityId,
} from './fixtures/domains/governance';
import { openGroupActorPage } from './fixtures/domains/groups';
import { holdZeroSubscription, waitForAppReady } from './fixtures/readiness';

async function readDashboardLayout(userId: string) {
  const [row] = await db()`
    select decision_terminal_dashboard
    from public.user_preference
    where user_id = ${userId}::uuid
  `;
  return row?.decision_terminal_dashboard;
}

test('distinguishes missing results from a completed tally @nightly @mobile', async ({
  browser,
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(240_000);
  const viewport = { width: 320, height: 740 };
  if (isMobile) await page.setViewportSize(viewport);
  const sql = db();
  const voteId = governanceEntityId(e2eRun, 'terminal-delayed-results');
  const title = `${e2eRun.prefix} Assembly majority`;
  await sql.begin(async tx => {
    await tx`update public.event set visibility='public', attendance_mode='offline' where id=${seed.eventId}`;
    await tx`insert into public.vote
      (id,agenda_item_id,title,status,purpose,majority_type,ballot_visibility,visibility,
       offline_electorate_size,electorate_snapshotted_at,closed_at)
      values (${voteId},${seed.agendaItemId},${title},'closed','closing','absolute','secret','public',6,now(),now())`;
    for (const [index, option] of [
      { label: 'Yes', semantic: 'accept', count: 3 },
      { label: 'No', semantic: 'reject', count: 0 },
      { label: 'Abstain', semantic: 'abstain', count: 3 },
    ].entries()) {
      const choiceId = governanceEntityId(e2eRun, `terminal-delayed-${option.semantic}`);
      await tx`insert into public.vote_choice(id,vote_id,label,semantic_key,order_index)
        values (${choiceId},${voteId},${option.label},${option.semantic},${index})`;
      await tx`insert into public.vote_offline_tally(vote_id,choice_id,phase,count)
        values (${voteId},${choiceId},'final',${option.count})`;
    }
  });

  const openVote = async (viewer: typeof page) => {
    await viewer.goto('/home', { waitUntil: 'domcontentloaded' });
    await waitForAppReady(viewer);
    await viewer.getByLabel('Decisions', { exact: true }).click();
    await viewer.getByRole('textbox', { name: 'Search decisions' }).fill(title);
    const vote = viewer
      .getByRole('region', { name: 'All global votes and elections' })
      .locator(`[data-vote-id="${voteId}"]`);
    await expect(vote.getByRole('link', { name: title, exact: true })).toBeVisible();
    return vote;
  };

  const subscription = await holdZeroSubscription(page, 'votes.decisionManagerProjection');
  const managerVote = await openVote(page);
  try {
    await expect.poll(subscription.pending).toBeGreaterThan(0);
    await expect(managerVote.getByText(/^tied$/i)).toHaveCount(0);
    await expect(managerVote.getByText(/^0 votes$/i)).toHaveCount(0);
    await expect(managerVote.getByRole('status')).toHaveText('Loading results');
  } finally {
    subscription.release();
  }
  await expect(managerVote.getByText(/^(failed|rejected)$/i)).toBeVisible({ timeout: 45_000 });
  await expect(managerVote.getByText(/^6 votes$/i)).toBeVisible();

  const observer = await openGroupActorPage(
    browser,
    e2eRun.actor('decision-observer'),
    isMobile ? { viewport, hasTouch: true, isMobile: true } : undefined
  );
  try {
    const observerVote = await openVote(observer.page);
    await expect(observerVote.getByText('Results unavailable', { exact: true })).toBeVisible();
    await expect(observerVote.getByText(/^closed$/i)).toBeVisible();
    await expect(observerVote.getByText(/^(tied|failed|rejected)$/i)).toHaveCount(0);
    await expect(observerVote.getByText(/^\d+ votes$/i)).toHaveCount(0);
  } finally {
    await observer.close();
  }
});

test('casts an indicative vote from the decision terminal and restores the tally @pr @mobile', async ({
  e2eRun,
  page,
  seed,
}) => {
  test.setTimeout(240_000);
  const sql = db();
  const voteId = governanceEntityId(e2eRun, 'terminal-vote');
  const acceptId = governanceEntityId(e2eRun, 'terminal-vote-accept');
  const rejectId = governanceEntityId(e2eRun, 'terminal-vote-reject');
  const title = `${e2eRun.prefix} Terminal vote`;

  await sql.begin(async transaction => {
    await transaction`
      update public.event set status = 'active', attendance_mode = 'online',
        current_agenda_item_id = ${seed.agendaItemId}::uuid where id = ${seed.eventId}::uuid
    `;
    await transaction`
      update public.agenda_item set type = 'vote', status = 'in-progress',
        voting_phase = 'indicative', activated_at = now() where id = ${seed.agendaItemId}::uuid
    `;
    await transaction`
      insert into public.vote (
        id, agenda_item_id, title, status, purpose, majority_type, closing_type,
        ballot_visibility, visibility, created_at, updated_at
      ) values (
        ${voteId}::uuid, ${seed.agendaItemId}::uuid, ${title}, 'indicative', 'closing',
        'relative', 'moderator', 'named', 'public', now(), now()
      )
    `;
    await transaction`
      insert into public.vote_choice (id, vote_id, label, semantic_key, order_index, created_at)
      values
        (${acceptId}::uuid, ${voteId}::uuid, 'Accept', 'accept', 0, now()),
        (${rejectId}::uuid, ${voteId}::uuid, 'Reject', 'reject', 1, now())
    `;
    await transaction`
      update public.voting_password set password_hash = ${fixtureVotingPasswordHash(E2E_VOTING_PIN)}
      where user_id = ${seed.userId}::uuid
    `;
  });

  const permissions = await holdZeroSubscription(page, 'rbac.viewerBloggerRelations');
  const openTerminal = page.getByLabel('Decisions', { exact: true });
  const widget = page.getByRole('region', { name: 'All global votes and elections' });
  const vote = widget.locator(`[data-vote-id="${voteId}"]`);
  const castVote = vote.getByRole('button', { name: 'Vote', exact: true });
  try {
    await page.goto('/home', { waitUntil: 'domcontentloaded' });
    await waitForAppReady(page);
    await openTerminal.click();
    await page.getByRole('textbox', { name: 'Search decisions' }).fill(title);
    await expect(castVote).toHaveAttribute('aria-busy', 'true', { timeout: 60_000 });
    await expect(castVote).toBeDisabled();
  } finally {
    permissions.release();
  }
  await castVote.click({ timeout: 60_000 });

  const dialog = page.getByRole('dialog', { name: 'Cast Vote' });
  await dialog.getByRole('button', { name: 'Support', exact: true }).click({ timeout: 15_000 });
  await dialog.getByRole('button', { name: 'Confirm', exact: true }).click({ timeout: 15_000 });
  const pin = page.getByRole('dialog', { name: 'Confirm with PIN' });
  await expect(pin.getByRole('textbox')).toHaveCount(E2E_VOTING_PIN.length);
  for (const [index, digit] of Array.from(E2E_VOTING_PIN).entries()) {
    await pin.getByRole('textbox', { name: `Digit ${index + 1}`, exact: true }).fill(digit);
  }
  await page.waitForFunction(
    () => {
      const status = document.querySelector(
        '[data-slot="vote-submission-overlay"] [role="status"]'
      );
      return (
        !!status &&
        status.textContent?.trim() === 'Vote submitted' &&
        status.getClientRects().length > 0 &&
        getComputedStyle(status).visibility === 'visible'
      );
    },
    undefined,
    { polling: 'raf', timeout: 60_000 }
  );
  await expect
    .poll(async () => {
      return sql`
        select choice.choice_id
        from public.indicative_choice_decision choice
        join public.indicative_voter_participation participation
          on participation.id = choice.voter_participation_id
        where choice.vote_id = ${voteId}::uuid and participation.user_id = ${seed.userId}::uuid
      `;
    })
    .toEqual([{ choice_id: acceptId }]);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  await openTerminal.click();
  await page.getByRole('textbox', { name: 'Search decisions' }).fill(title);
  await expect(vote.getByText(/^1 votes?$/i)).toBeVisible({ timeout: 60_000 });
  await expect(vote.getByText(/^1\/0\b/)).toHaveCount(0);
});

test('matches closed election winners and tallies between agenda and terminal @nightly @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(300_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const sql = db();
  const elections = [
    {
      key: 'empty',
      label: 'Election without ballots',
      votes: [0, 0],
      status: 'closed',
      seats: 1,
      badge: 'CLOSED',
      winners: 0,
    },
    {
      key: 'tied',
      label: 'Election with equal votes',
      votes: [1, 1],
      status: 'closed',
      seats: 1,
      badge: 'TIED',
      winners: 0,
    },
    {
      key: 'runoff',
      label: 'Election requiring a runoff',
      votes: [1, 1],
      status: 'runoff_required',
      seats: 1,
      badge: 'TIED',
      winners: 0,
    },
    {
      key: 'list',
      label: 'Election with two filled seats',
      votes: [2, 1],
      status: 'closed',
      seats: 2,
      badge: 'ELECTED',
      winners: 2,
    },
    {
      key: 'threshold',
      label: 'Election below the two-thirds threshold',
      votes: [3, 2],
      status: 'closed',
      seats: 1,
      badge: 'CLOSED',
      winners: 0,
    },
  ].map(election => ({
    ...election,
    title: `${e2eRun.prefix} ${election.label}`,
    agendaId: governanceEntityId(e2eRun, `${election.key}-terminal-agenda`),
    electionId: governanceEntityId(e2eRun, `${election.key}-terminal-election`),
    candidateIds: [
      governanceEntityId(e2eRun, `${election.key}-terminal-first`),
      governanceEntityId(e2eRun, `${election.key}-terminal-second`),
    ],
  }));

  await sql.begin(async transaction => {
    for (const [index, election] of elections.entries()) {
      const { agendaId, electionId, title, status, seats, votes, candidateIds } = election;
      await transaction`
        insert into public.agenda_item (
          id, event_id, creator_id, title, type, status, order_index, created_at, updated_at
        ) values (
          ${agendaId}, ${seed.eventId}, ${seed.userId}, ${title}, 'election', 'completed',
          ${10 + index}, now(), now()
        )
      `;
      await transaction`
        insert into public.election (
          id, agenda_item_id, title, status, majority_type, closing_type, ballot_visibility,
          visibility, election_mode, seat_count, max_votes, created_at, updated_at
        ) values (
          ${electionId}, ${agendaId}, ${title}, ${status},
          ${election.key === 'threshold' ? 'two_thirds' : 'relative'}, 'moderator',
          'secret', 'public', ${seats === 1 ? 'single' : 'list'}, ${seats}, ${seats}, now(), now()
        )
      `;
      await transaction`
        insert into public.election_candidate (id, election_id, user_id, status, order_index)
        values (${candidateIds[0]}, ${electionId}, ${seed.userId}, 'nominated', 0),
               (${candidateIds[1]}, ${electionId}, ${seed.extraUserId}, 'nominated', 1)
      `;
      if (seats > 1) {
        await transaction`
          insert into public.election_offline_tally (election_id, candidate_id, phase, count)
          values (${electionId}, ${candidateIds[0]}, 'final', ${votes[0]}),
                 (${electionId}, ${candidateIds[1]}, 'final', ${votes[1]})
        `;
      } else if (votes[0] > 0) {
        await transaction`
          insert into public.final_candidate_selection (election_id, candidate_id)
          select ${electionId}::uuid, ${candidateIds[0]}::uuid from generate_series(1, ${votes[0]}::int)
          union all
          select ${electionId}::uuid, ${candidateIds[1]}::uuid from generate_series(1, ${votes[1]}::int)
        `;
      }
    }
  });

  const candidateSelector = '[data-election-candidate-row="true"]';
  const winnerSelector = `${candidateSelector}[data-winner="true"]`;
  for (const election of elections) {
    await page.goto(`/event/${seed.eventId}/agenda/${election.agendaId}`, {
      waitUntil: 'domcontentloaded',
    });
    await waitForAppReady(page);
    const candidates = page.locator(candidateSelector);
    await expect(candidates, election.title).toHaveCount(2, { timeout: 35_000 });
    await expect(candidates).toContainText(election.votes.map(votes => `${votes} ·`));
    await expect(page.locator(winnerSelector)).toHaveCount(election.winners);
  }

  await page.goto('/home', { waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  await page.getByLabel('Decisions', { exact: true }).click();
  const search = page.getByRole('textbox', { name: 'Search decisions' });
  const widget = page.getByRole('region', { name: 'All global votes and elections' });
  for (const election of elections) {
    await search.fill(election.title);
    const result = widget.locator(`[data-election-id="${election.electionId}"]`);
    const candidates = result.locator(candidateSelector);
    await expect(candidates, election.title).toHaveCount(2, { timeout: 60_000 });
    await expect(candidates).toContainText(
      election.votes.map(votes => `${votes} ·`),
      {
        timeout: 35_000,
      }
    );
    await expect(result.locator(winnerSelector)).toHaveCount(election.winners);
    await expect(result.getByText(election.badge, { exact: true })).toBeVisible();
    await expect(result.getByRole('link', { name: election.title, exact: true })).toHaveAttribute(
      'href',
      `/event/${seed.eventId}/agenda/${election.agendaId}`
    );
    await expect(result.getByRole('button', { name: 'Vote', exact: true })).toHaveCount(0);
  }
});

test('finds decisions, toggles event roles and restores the keyboard layout after reload @nightly @mobile', async ({
  page,
  seed,
  isMobile,
}) => {
  test.setTimeout(240_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 720 });
  await page.goto('/home', { waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  await page.getByLabel('Decisions', { exact: true }).click();

  const widget = page.getByRole('region', { name: 'All global votes and elections' });
  const search = page.getByRole('textbox', { name: 'Search decisions' });
  const roleFilter = widget.getByRole('button', { name: 'My event roles' });
  const election = widget
    .locator(`[data-election-id="${seed.electionId}"]`)
    .getByRole('link', { name: seed.electionTitle, exact: true });
  await expect(election).toBeVisible({ timeout: 45_000 });
  await roleFilter.click();
  await expect(roleFilter).toHaveAttribute('aria-pressed', 'true');
  await roleFilter.click();
  await expect(roleFilter).toHaveAttribute('aria-pressed', 'false');
  await search.fill('no matching decision in this test');
  await expect(widget.getByText('No matching decisions.', { exact: true })).toBeVisible();
  await search.fill(seed.electionTitle);
  await expect(election).toBeVisible();

  const readLayout = () => readDashboardLayout(seed.userId);
  await page.getByRole('button', { name: 'Reset decision terminal layout' }).click();
  await expect.poll(readLayout, { timeout: 45_000 }).toMatchObject({
    widgets: expect.arrayContaining([
      expect.objectContaining({ id: 'widget-global-decision-timeline' }),
    ]),
  });
  const initialLayout = await readLayout();
  const handle = widget.getByRole('button', { name: 'Move All global votes and elections' });
  const gridItem = widget.locator('xpath=..');
  const initialPosition = await gridItem.evaluate(element => getComputedStyle(element).transform);
  await handle.focus();
  await handle.press('ArrowDown');
  await expect.poll(readLayout, { timeout: 45_000 }).not.toEqual(initialLayout);
  await expect
    .poll(() => gridItem.evaluate(element => getComputedStyle(element).transform))
    .not.toBe(initialPosition);
  const movedPosition = await gridItem.evaluate(async element => {
    await Promise.allSettled(element.getAnimations().map(animation => animation.finished));
    return getComputedStyle(element).transform;
  });

  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  await expect(widget).toBeVisible();
  await expect
    .poll(() => gridItem.evaluate(element => getComputedStyle(element).transform ?? ''))
    .toBe(movedPosition);
  await page.getByRole('button', { name: 'Reset decision terminal layout' }).click();
  await expect.poll(readLayout, { timeout: 45_000 }).toEqual(initialLayout);
});

test('moves a decision widget with a touch drag and restores its position @nightly @mobile', async ({
  page,
  seed,
  isMobile,
}) => {
  test.skip(!isMobile, 'Requires the touch browser profile');
  test.setTimeout(240_000);

  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto('/home', { waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  await page.getByLabel('Decisions', { exact: true }).click();

  const readLayout = () => readDashboardLayout(seed.userId);
  await page.getByRole('button', { name: 'Reset decision terminal layout' }).click();
  await expect.poll(readLayout, { timeout: 45_000 }).toMatchObject({
    widgets: expect.arrayContaining([
      expect.objectContaining({ id: 'widget-global-decision-timeline' }),
    ]),
  });
  const initialLayout = await readLayout();
  const widget = page.getByRole('region', { name: 'All global votes and elections' });
  const handle = widget.getByRole('button', { name: 'Move All global votes and elections' });
  const gridItem = widget.locator('xpath=..');
  const position = () => gridItem.evaluate(element => getComputedStyle(element).transform);
  const settlePosition = () =>
    gridItem.evaluate(async element => {
      await Promise.allSettled(element.getAnimations().map(animation => animation.finished));
      return getComputedStyle(element).transform;
    });
  const initialPosition = await settlePosition();
  await handle.scrollIntoViewIfNeeded();
  const origin = await handle.boundingBox();
  if (!origin) throw new Error('Decision widget handle is outside the viewport');
  const x = origin.x + origin.width / 2;
  const y = origin.y + origin.height / 2;
  const destination = Math.min(y + 420, 690);
  expect(destination - y).toBeGreaterThan(200);

  const touch = await page.context().newCDPSession(page);
  try {
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let step = 1; step <= 8; step += 1) {
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x, y: y + (destination - y) * (step / 8) }],
      });
    }
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } finally {
    await touch.detach();
  }

  await expect.poll(readLayout, { timeout: 45_000 }).not.toEqual(initialLayout);
  await expect.poll(position).not.toBe(initialPosition);
  const movedPosition = await settlePosition();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  await expect.poll(position, { timeout: 45_000 }).toBe(movedPosition);
  await page.getByRole('button', { name: 'Reset decision terminal layout' }).click();
  await expect.poll(readLayout, { timeout: 45_000 }).toEqual(initialLayout);
});
