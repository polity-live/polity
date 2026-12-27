import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures/test';
import { db } from './fixtures/db';
import { waitForAppReady } from './fixtures/readiness';
import { gotoReady, openGroupActorPage } from './fixtures/domains/groups';
import {
  governanceEntityId,
  seedChangeRequest,
  seedProcessBranches,
} from './fixtures/domains/governance';

test('configures internal voting by keyboard or touch and closes a vote at its saved deadline @nightly @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(240_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const sql = db();
  const process = await seedProcessBranches(sql, e2eRun, seed);
  const voterRole = governanceEntityId(e2eRun, 'internal-voting-settings-voter');
  const voteRight = governanceEntityId(e2eRun, 'internal-voting-settings-vote-right');
  await sql`
    insert into public.role (id, name, scope, amendment_id, assignment_mode, visibility, assignee_kind)
      values (${voterRole}, 'Amendment voter', 'amendment', ${seed.amendmentId}, 'assigned', 'public', 'member');
    insert into public.action_right (id, resource, action, role_id, amendment_id)
      values (${voteRight}, 'amendments', 'vote', ${voterRole}, ${seed.amendmentId});
    update public.amendment_collaborator set role_id = ${voterRole}, status = 'active'
      where amendment_id = ${seed.amendmentId} and user_id = ${seed.userId};
  `;
  const addition = 'Review this policy each year.';
  const text = `${e2eRun.prefix} accepted variant`;

  const settings = `/amendment/${seed.amendmentId}/settings`;
  const activate = (locator: Locator) => (isMobile ? locator.tap() : locator.press('Enter'));
  const openWorkflowSettings = async () => {
    await gotoReady(page, settings);
    await activate(page.getByRole('tab', { name: 'Workflow', exact: true }));
  };
  await openWorkflowSettings();
  const closingRules = page.getByRole('radiogroup', {
    name: 'Close internal change request votes',
  });
  const allVoters = closingRules.getByRole('radio', {
    name: 'When all collaborators with vote right have voted',
    exact: true,
  });
  const timer = closingRules.getByRole('radio', { name: 'After a configured time', exact: true });
  const visibility = page.getByRole('radiogroup', {
    name: 'Visibility of internally decided change requests',
  });
  const publicResult = visibility.getByRole('radio', { name: 'Public', exact: true });
  const collaborators = visibility.getByRole('radio', { name: 'Only collaborators', exact: true });
  const duration = page.getByRole('spinbutton', { name: 'Duration in minutes' });

  await expect(allVoters).toBeChecked({ timeout: 8_000 });
  await expect(publicResult).toBeChecked();
  await expect(duration).toBeHidden();
  if (isMobile) {
    await timer.tap();
    await collaborators.tap();
  } else {
    await allVoters.press('ArrowDown');
    await expect(timer).toBeFocused();
    await publicResult.press('ArrowDown');
    await expect(collaborators).toBeFocused();
  }
  await expect(timer).toBeChecked();
  await expect(allVoters).not.toBeChecked();
  await expect(collaborators).toBeChecked();
  await expect(publicResult).not.toBeChecked();
  await duration.fill('1');
  await activate(page.getByRole('button', { name: 'Save Changes', exact: true }));
  await expect
    .poll(
      async () => {
        const [row] = await sql`
        select internal_cr_voting_close_trigger, internal_cr_voting_duration_minutes,
               internal_cr_resolution_visibility
        from public.amendment where id = ${seed.amendmentId}::uuid
      `;
        return row;
      },
      { timeout: 25_000 }
    )
    .toMatchObject({
      internal_cr_voting_close_trigger: 'after_minutes',
      internal_cr_voting_duration_minutes: 1,
      internal_cr_resolution_visibility: 'collaborators',
    });

  await openWorkflowSettings();
  await expect(timer).toBeChecked();
  await expect(duration).toHaveValue('1');
  await expect(collaborators).toBeChecked();

  const editorUrl = `/amendment/${seed.amendmentId}/text?branch=${process.mainBranchId}`;
  await gotoReady(page, editorUrl);
  const setEditingMode = async (current: string, next: RegExp, stored: string) => {
    await activate(page.getByRole('button', { name: current, exact: true }));
    await activate(page.getByRole('menuitemradio', { name: next }));
    await expect
      .poll(
        async () => {
          const [branch] = await sql`select editing_mode from public.amendment_process_branch
          where id = ${process.mainBranchId}::uuid`;
          return branch?.editing_mode;
        },
        { timeout: 25_000 }
      )
      .toBe(stored);
  };
  await setEditingMode('Collaborative Editing', /Internal Suggestions/i, 'suggest_internal');
  const editor = page
    .locator('[data-slate-editor="true"][contenteditable="true"]')
    .filter({ hasText: text });
  const original = editor.getByText(text, { exact: true });
  await expect(original).toBeVisible({ timeout: 30_000 });
  if (isMobile) await original.tap();
  else await original.click();
  await page.keyboard.press('Control+End');
  await page.keyboard.insertText(` ${addition}`);
  await expect(editor).toContainText(addition);
  await page.keyboard.press('Tab');
  const requests = () => sql`select id, title, status from public.change_request
    where amendment_id = ${seed.amendmentId}::uuid
      and process_branch_id = ${process.mainBranchId}::uuid`;
  await expect.poll(async () => (await requests()).length, { timeout: 30_000 }).toBe(1);
  const [request] = await requests();
  expect(request.status).toBe('open');
  await setEditingMode('Internal Suggestions', /Internal Voting Mode/i, 'vote_internal');

  const storedResult = async () => {
    const [row] = await sql`
      select status, voting_status, voting_deadline, updated_at, votes_for, visibility_scope
      from public.change_request where id = ${request.id}::uuid
    `;
    return row;
  };
  await expect
    .poll(async () => (await storedResult()).voting_deadline, { timeout: 25_000 })
    .toBeTruthy();
  const { voting_deadline: deadline } = await storedResult();
  expect(new Date(deadline).getTime()).toBeGreaterThan(Date.now());

  const review = `/amendment/${seed.amendmentId}/change-requests?branch=${process.mainBranchId}`;
  await gotoReady(page, review);
  const card = page.locator('[data-slot="card"]').filter({
    has: page
      .locator('[data-slot="change-request-summary"]')
      .getByText(request.title, { exact: true }),
  });
  const accept = card.locator('[data-action-id="agendas.change-request.internal-vote.accept"]');
  await expect(accept).toBeVisible({ timeout: 25_000 });
  await activate(accept);
  await expect
    .poll(storedResult, { timeout: 25_000 })
    .toMatchObject({ status: 'open', votes_for: 1 });
  await expect(accept).toHaveAttribute('aria-pressed', 'true');

  await expect
    .poll(async () => (await storedResult()).voting_status, { timeout: 100_000 })
    .toBe('completed');
  const result = await storedResult();
  expect(result).toMatchObject({
    status: 'accepted',
    voting_status: 'completed',
    votes_for: 1,
    visibility_scope: 'collaborators',
  });
  expect(new Date(result.updated_at).getTime()).toBeGreaterThanOrEqual(
    new Date(deadline).getTime()
  );
  await expect(card.getByText('Accepted', { exact: true })).toBeVisible();
  await expect(accept).toHaveCount(0);

  await gotoReady(page, editorUrl);
  const acceptedText = page.locator('[data-slate-editor="true"]:visible').filter({ hasText: text });
  await expect(acceptedText).toContainText(addition);
  const [document] =
    await sql`select content from public.document where id = ${process.documentId}::uuid`;
  expect(JSON.stringify(document.content)).not.toContain('suggestion_');
});

test('explains a missed majority on an event change request @nightly @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(155_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const sql = db();
  const process = await seedProcessBranches(sql, e2eRun, seed);
  const requestId = await seedChangeRequest(sql, e2eRun, seed, process.mainBranchId, 'rejected');
  const voteId = governanceEntityId(e2eRun, 'change-request-majority');
  const stepId = governanceEntityId(e2eRun, 'change-request-majority-step');
  const processStepId = governanceEntityId(e2eRun, 'change-request-majority-process-step');
  await sql.begin(async tx => {
    await tx`update public.event set status='active', attendance_mode='offline' where id=${seed.eventId}`;
    await tx`update public.agenda_item set type='amendment', status='completed', voting_phase='closed',
      amendment_id=${seed.amendmentId} where id=${seed.agendaItemId}`;
    await tx`delete from public.election where id=${seed.electionId}`;
    await tx`insert into public.amendment_process_step_run
      (id,process_run_id,branch_id,event_id,agenda_item_id,status)
      values (${processStepId},${process.processRunId},${process.mainBranchId},${seed.eventId},
              ${seed.agendaItemId},'completed')`;
    await tx`insert into public.vote
      (id,agenda_item_id,amendment_id,title,status,purpose,majority_type,ballot_visibility,closed_at)
      values (${voteId},${seed.agendaItemId},${seed.amendmentId},'Change vote','closed',
              'change_request','absolute','secret',now())`;
    for (const [index, option] of [
      { label: 'Yes', semantic: 'accept', count: 3 },
      { label: 'No', semantic: 'reject', count: 0 },
      { label: 'Abstain', semantic: 'abstain', count: 3 },
    ].entries()) {
      const choiceId = governanceEntityId(e2eRun, `change-request-majority-${option.semantic}`);
      await tx`insert into public.vote_choice(id,vote_id,label,semantic_key,order_index)
        values (${choiceId},${voteId},${option.label},${option.semantic},${index})`;
      await tx`insert into public.vote_offline_tally(vote_id,choice_id,phase,count)
        values (${voteId},${choiceId},'final',${option.count})`;
    }
    await tx`insert into public.agenda_item_change_request
      (id,agenda_item_id,change_request_id,vote_id,process_branch_id,status,result_status)
      values (${stepId},${seed.agendaItemId},${requestId},${voteId},${process.mainBranchId},'completed','rejected')`;
  });

  await gotoReady(page, `/event/${seed.eventId}/agenda/${seed.agendaItemId}`);
  const summary = page.locator('[data-slot="change-request-summary"]').filter({
    hasText: `${e2eRun.prefix} Change request`,
  });
  const card = page.locator('[data-slot="card"]').filter({ has: summary }).last();
  const toggle = card.locator('[data-action-id="agendas.change-request.details.toggle"]');
  await expect(toggle).toBeVisible({ timeout: 35_000 });
  if ((await toggle.getAttribute('aria-expanded')) === 'false') {
    if (isMobile) await toggle.tap();
    else await toggle.press('Enter');
  }
  await expect(
    card.getByText('The motion was rejected. It needed 4 votes in favor and received 3.')
  ).toBeVisible();
  await expect(card.locator('[data-slot="vote-result-option"]')).toHaveCount(3);
  await expect(card.locator('[data-slot="vote-result-option"][data-winner="true"]')).toHaveCount(0);
});

test('proposes, reviews, accepts, and versions a document change @pr @critical @acceptance', async ({
  e2eRun,
  page,
  seed,
}) => {
  const sql = db();
  const process = await seedProcessBranches(sql, e2eRun, seed);
  const changeRequestId = await seedChangeRequest(sql, e2eRun, seed, process.mainBranchId);
  const roleId = governanceEntityId(e2eRun, 'amendment-voter-role');
  const actionRightId = governanceEntityId(e2eRun, 'amendment-vote-right');
  const suggestionContent = [
    {
      type: 'p',
      children: [
        {
          text: 'Accepted clause',
          suggestion_insert: { id: 'governance-suggestion-1', type: 'insert' },
        },
      ],
    },
  ];

  await sql`
    insert into public.role (
      id, name, description, scope, amendment_id, assignment_mode,
      visibility, assignee_kind, sort_order, created_at
    ) values (
      ${roleId}::uuid, 'Amendment voter', to_jsonb('Can vote on amendment changes'::text),
      'amendment', ${seed.amendmentId}::uuid, 'assigned', 'public', 'member', 0, now()
    );
    insert into public.action_right (
      id, resource, action, role_id, amendment_id, created_at
    ) values (
      ${actionRightId}::uuid, 'amendments', 'vote', ${roleId}::uuid,
      ${seed.amendmentId}::uuid, now()
    );
    update public.amendment_collaborator
    set role_id = ${roleId}::uuid, status = 'active'
    where amendment_id = ${seed.amendmentId}::uuid
      and user_id = ${seed.userId}::uuid;
    update public.amendment_process_branch
    set editing_mode = 'vote_internal',
        discussions = jsonb_build_array(jsonb_build_object(
          'id', 'governance-suggestion-1',
          'crId', 'CR-1',
          'changeRequestEntityId', ${changeRequestId}::text
        )),
        updated_at = now()
    where id = ${process.mainBranchId}::uuid;
    update public.document
    set content = ${JSON.stringify(suggestionContent)}::jsonb, updated_at = now()
    where id = ${process.documentId}::uuid;
    update public.change_request
    set suggestion_id = 'governance-suggestion-1',
        title = 'CR-1',
        voting_status = 'open',
        updated_at = now()
    where id = ${changeRequestId}::uuid;
  `;

  const versionCountBefore = await sql`
    select count(*)::int as count
    from public.document_version
    where document_id = ${process.documentId}::uuid
  `;

  await page.goto(`/amendment/${seed.amendmentId}/change-requests?branch=${process.mainBranchId}`);
  await waitForAppReady(page);
  const changeRequestCard = page.locator('[data-slot="card"]').filter({
    has: page.getByText('CR-1', { exact: true }),
  });
  await expect(changeRequestCard).toBeVisible();
  await changeRequestCard
    .locator('[data-action-id="agendas.change-request.internal-vote.accept"]')
    .click();

  await expect
    .poll(async () => {
      const rows = await sql`
        select status, voting_status
        from public.change_request
        where id = ${changeRequestId}::uuid
      `;
      return `${rows[0]?.status}:${rows[0]?.voting_status}`;
    })
    .toMatch(/^(accepted|approved|completed):completed$/);

  await expect
    .poll(async () => {
      const rows = await sql`
        select count(*)::int as count
        from public.document_version
        where document_id = ${process.documentId}::uuid
      `;
      return Number(rows[0]?.count ?? 0);
    })
    .toBe(Number(versionCountBefore[0]?.count ?? 0) + 1);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  await expect(
    page.locator('[data-slot="card"]').filter({
      has: page.getByText('CR-1', { exact: true }),
    })
  ).toBeVisible();
});

test('reviews a text suggestion, changes a vote and preserves the text after rejection @nightly @mobile', async ({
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
  const process = await seedProcessBranches(sql, e2eRun, seed);
  const voter = e2eRun.actor('text-suggestion-reviewer');
  const reviewer = await openGroupActorPage(
    browser,
    voter,
    isMobile ? { viewport, hasTouch: true, isMobile: true } : undefined
  );
  const roleId = governanceEntityId(e2eRun, 'text-suggestion-voter');
  const voteRightId = governanceEntityId(e2eRun, 'text-suggestion-vote-right');
  const collaborationId = governanceEntityId(e2eRun, 'text-suggestion-voter-membership');
  const baseText = `${e2eRun.prefix} accepted variant`;
  const suggestion = 'Add a monthly public review.';
  const editorRoute = `/amendment/${seed.amendmentId}/text?branch=${process.mainBranchId}`;
  const reviewRoute = `/amendment/${seed.amendmentId}/change-requests?branch=${process.mainBranchId}`;
  const action = (scope: Locator | Page, id: string) => scope.locator(`[data-action-id="${id}"]`);
  const activate = async (target: Locator) => {
    await expect(target).toBeVisible({ timeout: 30_000 });
    await expect(target).toBeEnabled({ timeout: 30_000 });
    if (isMobile) await target.tap();
    else await target.press('Enter');
  };
  const mode = async (current: string, next: string, stored: string) => {
    await activate(page.getByRole('button', { name: current, exact: true }));
    await activate(page.getByRole('menuitemradio', { name: new RegExp(next, 'i') }));
    await expect
      .poll(
        async () =>
          (
            await sql`select editing_mode from public.amendment_process_branch
        where id=${process.mainBranchId}`
          )[0]?.editing_mode
      )
      .toBe(stored);
  };
  const document = () => sql`select content from public.document where id=${process.documentId}`;
  const versions = async () =>
    Number(
      (
        await sql`select count(*)::int as count
    from public.document_version where document_id=${process.documentId}`
      )[0].count
    );

  try {
    await sql`
      update public.amendment set internal_cr_voting_close_trigger='after_minutes',
        internal_cr_voting_duration_minutes=90 where id=${seed.amendmentId};
      insert into public.role (id,name,scope,amendment_id,assignment_mode,visibility,assignee_kind)
        values (${roleId},'Amendment reviewer','amendment',${seed.amendmentId},'assigned','public','member');
      insert into public.action_right (id,resource,action,role_id,amendment_id)
        values (${voteRightId},'amendments','vote',${roleId},${seed.amendmentId});
      insert into public.amendment_collaborator (id,amendment_id,user_id,role_id,status,visibility)
        values (${collaborationId},${seed.amendmentId},${voter.id},${roleId},'active','public');
    `;
    await gotoReady(page, editorRoute);
    await mode('Collaborative Editing', 'Internal Suggestions', 'suggest_internal');
    const editor = page.locator('[data-slate-editor="true"][contenteditable="true"]');
    await expect(editor).toContainText(baseText, { timeout: 30_000 });
    await editor.getByText(baseText, { exact: true }).click();
    await page.keyboard.press('Control+End');
    await page.keyboard.insertText(` ${suggestion}`);
    await expect(editor).toContainText(suggestion);
    await page.keyboard.press('Tab');
    const requests = () => sql`select id,title,status,voting_status,new_text
      from public.change_request where amendment_id=${seed.amendmentId}
        and process_branch_id=${process.mainBranchId}`;
    await expect.poll(async () => (await requests()).length, { timeout: 35_000 }).toBe(1);
    const [request] = await requests();
    expect(request).toMatchObject({ status: 'open' });
    expect(JSON.stringify((await document())[0].content)).toContain('suggestion_');
    await mode('Internal Suggestions', 'Internal Voting Mode', 'vote_internal');

    await gotoReady(page, reviewRoute);
    await gotoReady(reviewer.page, reviewRoute);
    const card = (target: Page) =>
      target.locator('[data-slot="card"]').filter({
        has: target.locator('[data-slot="change-request-summary"]').getByText(request.title, {
          exact: true,
        }),
      });
    const ownerCard = card(page);
    const reviewerCard = card(reviewer.page);
    const results = () => sql`select status,voting_status,votes_for,votes_against,votes_abstain
      from public.change_request where id=${request.id}`;
    const ballots = () => sql`select vote from public.change_request_vote
      where change_request_id=${request.id} and user_id=${voter.id}`;
    const choice = (value: string) =>
      action(reviewerCard, `agendas.change-request.internal-vote.${value}`);
    const close = (target: Page) =>
      action(target, 'agendas.change-request-list.internal-vote.close-open');
    await expect(ownerCard).toBeVisible();
    await expect(reviewerCard).toBeVisible();
    await expect(close(reviewer.page)).toHaveCount(0);
    const versionCount = await versions();

    for (const [vote, counts] of [
      ['accept', { votes_for: 1, votes_against: 0, votes_abstain: 0 }],
      ['abstain', { votes_for: 0, votes_against: 0, votes_abstain: 1 }],
      ['reject', { votes_for: 0, votes_against: 1, votes_abstain: 0 }],
    ] as const) {
      await activate(choice(vote));
      await expect.poll(async () => Array.from(await ballots())).toEqual([{ vote }]);
      await expect
        .poll(async () => (await results())[0])
        .toMatchObject({
          ...counts,
          status: 'open',
        });
      await expect(choice(vote)).toHaveAttribute('aria-pressed', 'true');
    }

    await reviewer.page.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(reviewer.page);
    await expect(choice('reject')).toHaveAttribute('aria-pressed', 'true');
    await expect(choice('accept')).toHaveAttribute('aria-pressed', 'false');
    await expect(choice('abstain')).toHaveAttribute('aria-pressed', 'false');
    await expect(ownerCard.getByText('Vote recorded', { exact: true })).toHaveCount(0);
    await expect(action(ownerCard, 'agendas.change-request.internal-vote.reject')).toHaveAttribute(
      'aria-pressed',
      'false'
    );
    await activate(close(page));
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toContainText(/0 accept, 1 reject, 0 abstain/i);
    await activate(dialog.getByRole('button', { name: 'Cancel', exact: true }));
    await expect(dialog).toBeHidden();
    expect((await results())[0]).toMatchObject({ status: 'open', votes_against: 1 });
    expect(await versions()).toBe(versionCount);
    await activate(close(page));
    await activate(action(dialog, 'agendas.change-request-list.internal-vote.close-confirm'));
    await expect
      .poll(async () => (await results())[0])
      .toMatchObject({
        status: 'rejected',
        voting_status: 'completed',
        votes_against: 1,
      });
    await expect.poll(versions).toBe(versionCount + 1);
    const [storedDocument] = await document();
    expect(JSON.stringify(storedDocument.content)).toContain(baseText);
    expect(JSON.stringify(storedDocument.content)).not.toContain(suggestion);
    expect(JSON.stringify(storedDocument.content)).not.toContain('suggestion_');

    await expect(reviewerCard.getByText('Rejected', { exact: true })).toBeVisible({
      timeout: 30_000,
    });
    await expect(choice('reject')).toHaveCount(0);
    await gotoReady(reviewer.page, editorRoute);
    const reviewedDocument = reviewer.page
      .locator('[data-slate-editor="true"]:visible')
      .filter({ hasText: baseText });
    await expect(reviewedDocument).toContainText(baseText);
    await expect(reviewedDocument).not.toContainText(suggestion);
  } finally {
    await reviewer.close();
  }
});
