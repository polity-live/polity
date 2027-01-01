import type { Locator, Page } from '@playwright/test';
import {
  createCorridorCityDesignObject,
  createPointCityDesignObject,
} from '@/features/amendments/city-design/logic/cityDesignPlacement';
import { createEmptyCityDesignState } from '@/features/amendments/city-design/state/cityDesignReducer';
import { db } from './fixtures/db';
import { governanceEntityId, seedProcessBranches } from './fixtures/domains/governance';
import { gotoReady, openGroupActorPage } from './fixtures/domains/groups';
import { expect, test } from './fixtures/test';

const action = (page: Page, id: string) =>
  page.locator(`[data-action-id="amendments.city-cr.${id}"]:visible`);

test('keeps the focused street centered when changing the 3D comparison @nightly @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(155_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const sql = db();
  const process = await seedProcessBranches(sql, e2eRun, seed);
  const designId = governanceEntityId(e2eRun, 'city-qa-comparison-design');
  const requestId = governanceEntityId(e2eRun, 'city-qa-comparison-marker');
  const street = createCorridorCityDesignObject({
    id: governanceEntityId(e2eRun, 'city-qa-comparison-street'),
    type: 'street',
    start: { x: 21, z: -10 },
    end: { x: 39, z: -10 },
    width: 6,
  });
  await sql`
    insert into public.amendment_city_design (id, amendment_id, created_by_id, title, design_state)
    values (${designId}, ${seed.amendmentId}, ${seed.userId}, 'QA comparison',
      ${sql.json({ ...createEmptyCityDesignState(), comparisonMode: 'new_design', objects: [street] })})
  `;
  await sql`
    insert into public.change_request (
      id, amendment_id, process_branch_id, user_id, title, status, voting_status,
      source_type, source_id, change_type, original_properties, new_properties, visibility_scope
    ) values (
      ${requestId}, ${seed.amendmentId}, ${process.mainBranchId}, ${seed.userId}, 'Widen the street',
      'open', 'open', 'city_design_object', ${street.id}, 'update',
      ${sql.json({ cityDesignId: designId, object: street })},
      ${sql.json({ cityDesignId: designId, object: { ...street, geometry: { ...street.geometry, width: 7 } } })},
      'public'
    );
  `;
  await gotoReady(page, `/amendment/${seed.amendmentId}/citydesign?branch=${process.mainBranchId}`);
  const canvas = page.locator('[data-tutorial-anchor="city-design-map-canvas"] canvas:visible');
  await expect(canvas).toHaveAttribute('data-engine', /three\.js/, { timeout: 25_000 });
  const activate = (item: Locator) =>
    isMobile ? item.tap({ timeout: 12_000 }) : item.click({ timeout: 12_000 });
  const cityAction = (id: string) =>
    page.locator(`[data-action-id="amendments.city-${id}"]:visible`);
  const marker = page.getByTestId(`city-design-cr-marker-${requestId}`);
  const distanceFromCenter = () =>
    marker.evaluateAll(([element]) =>
      element instanceof HTMLElement
        ? Math.hypot(
            Number.parseFloat(element.style.left) - 50,
            Number.parseFloat(element.style.top) - 50
          )
        : Number.POSITIVE_INFINITY
    );
  await activate(cityAction('objects.open.menu'));
  await activate(
    page.getByRole('menuitem', { name: `Residential street ${street.id.slice(0, 6)}`, exact: true })
  );
  await activate(cityAction('object-popover.focus.object'));
  await expect.poll(distanceFromCenter, { timeout: 15_000 }).toBeLessThan(3);

  const comparison = cityAction('comparison.open.menu');
  const chooseComparison = async (current: string, label: string) => {
    await activate(comparison);
    await expect(page.getByRole('menuitemradio', { name: current, exact: true })).toBeChecked();
    await activate(page.getByRole('menuitemradio', { name: label, exact: true }));
    await expect(comparison).toHaveAttribute('aria-expanded', 'false');
  };
  await chooseComparison('New design', 'Split');
  await expect.poll(distanceFromCenter, { timeout: 15_000 }).toBeLessThan(3);
  await chooseComparison('Split', 'Overlay');
  await expect.poll(distanceFromCenter, { timeout: 15_000 }).toBeLessThan(3);
  await chooseComparison('Overlay', 'Original');
  await expect(marker).toHaveCount(0);
  await chooseComparison('Original', 'New design');
  await expect.poll(distanceFromCenter, { timeout: 15_000 }).toBeLessThan(3);
});

async function seedCityVoteRole(
  sql: ReturnType<typeof db>,
  e2eRun: Parameters<typeof governanceEntityId>[0],
  amendmentId: string
) {
  const roleId = governanceEntityId(e2eRun, 'city-qa-voter-role');
  const voteId = governanceEntityId(e2eRun, 'city-qa-vote-right');
  const viewId = governanceEntityId(e2eRun, 'city-qa-view-right');
  await sql`insert into public.role (id,name,scope,amendment_id,assignment_mode,visibility,created_at)
    values (${roleId},'QA City voter','amendment',${amendmentId},'assigned','public',now())`;
  await sql`insert into public.action_right (id,resource,action,role_id,amendment_id,created_at) values
      (${voteId},'amendments','vote',${roleId},${amendmentId},now()),
      (${viewId},'amendments','view',${roleId},${amendmentId},now())`;
  return roleId;
}

test('proposes a tree from the map and applies it only after approval @nightly @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(220_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const sql = db();
  const process = await seedProcessBranches(sql, e2eRun, seed);
  const designId = governanceEntityId(e2eRun, 'city-qa-authored-proposal');
  const roleId = await seedCityVoteRole(sql, e2eRun, seed.amendmentId);
  await sql`update public.amendment_collaborator set role_id=${roleId}
    where amendment_id=${seed.amendmentId} and user_id=${seed.userId}`;
  await sql`update public.amendment set internal_cr_voting_close_trigger='after_minutes',
    internal_cr_voting_duration_minutes=90 where id=${seed.amendmentId}`;
  await sql`update public.amendment_process_branch set editing_mode='suggest_internal' where id=${process.mainBranchId}`;
  await sql`insert into public.amendment_city_design (id,amendment_id,created_by_id,title,design_state)
    values (${designId},${seed.amendmentId},${seed.userId},'QA tree proposal',${sql.json(createEmptyCityDesignState())})`;
  const route = `/amendment/${seed.amendmentId}/citydesign?branch=${process.mainBranchId}`;
  const activate = (item: Locator) => (isMobile ? item.tap() : item.click());
  await gotoReady(page, route);
  const trees = page.locator('[data-tutorial-anchor="city-design-trees-menu"]:visible');
  await expect(trees).toBeVisible({ timeout: 25_000 });
  await activate(trees);
  await activate(page.locator('[data-tutorial-anchor="city-design-tree-deciduous"]:visible'));
  await expect(trees).toHaveAttribute('aria-expanded', 'false');

  const canvas = page.locator('[data-tutorial-anchor="city-design-map-canvas"] canvas:visible');
  await expect(canvas).toBeVisible();
  const bounds = (await canvas.boundingBox())!;
  for (const [x, y] of [
    [0.38, 0.67],
    [0.49, 0.6],
    [0.61, 0.66],
  ]) {
    const position = { x: Math.round(bounds.width * x), y: Math.round(bounds.height * y) };
    if (isMobile) await canvas.tap({ position });
    else await canvas.click({ position });
  }
  await activate(page.locator('[data-action-id="amendments.city-canvas.finish.path-placement"]'));
  const save = page.locator('[data-action-id="amendments.city-topbar.save.design"]:visible');
  await expect(save).toBeEnabled();
  await activate(save);

  const requests = () => sql`select id, source_type, source_id, change_type, new_properties
    from public.change_request where amendment_id=${seed.amendmentId}
      and process_branch_id=${process.mainBranchId}`;
  await expect
    .poll(async () => Array.from(await requests()), { timeout: 25_000 })
    .toEqual([
      expect.objectContaining({
        source_type: 'city_design_object',
        source_id: expect.any(String),
        change_type: 'insert',
        new_properties: expect.objectContaining({
          cityDesignId: designId,
          object: expect.objectContaining({
            type: 'tree',
            properties: expect.objectContaining({ species: 'deciduous' }),
          }),
        }),
      }),
    ]);
  const [request] = await requests();
  expect(request.source_id).toBe(request.new_properties.object.id);
  const savedDesign = async () =>
    (
      await sql`select content_revision, design_state->'objects' as objects
    from public.amendment_city_design where id=${designId}`
    )[0];
  const originalDesign = await savedDesign();
  expect(originalDesign.objects).toEqual([]);

  await page.reload({ waitUntil: 'domcontentloaded' });
  const proposal = action(page, 'select.list-item');
  await expect(proposal).toHaveCount(1, { timeout: 25_000 });
  await expect(proposal.getByText('CR-1', { exact: true })).toBeVisible();
  await expect(proposal).toHaveText(/tree/i);
  await activate(proposal);
  await expect(action(page, 'toggle.diff')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByText('Voting Required', { exact: true })).toBeHidden();
  await expect(action(page, 'vote.accept')).toBeHidden();

  const editingMode = page.locator('[data-action-id="amendments.city-topbar.open.editing-mode"]');
  await activate(editingMode);
  await activate(page.getByRole('menuitemradio', { name: /internal voting mode/i }));
  await expect(editingMode).toHaveAccessibleName('Internal Voting Mode');
  await expect
    .poll(
      async () =>
        (
          await sql`select editing_mode from public.amendment_process_branch
        where id=${process.mainBranchId}`
        )[0]?.editing_mode
    )
    .toBe('vote_internal');
  if (!(await action(page, 'vote.accept').isVisible())) await activate(proposal);
  const accept = action(page, 'vote.accept');
  await activate(accept);
  await expect(accept).toHaveAttribute('aria-pressed', 'true');
  await expect
    .poll(
      async () =>
        (
          await sql`select vote from public.change_request_vote
        where change_request_id=${request.id} and user_id=${seed.userId}`
        )[0]?.vote
    )
    .toBe('accept');
  expect(await savedDesign()).toEqual(originalDesign);
  await activate(action(page, 'open.finalize-dialog'));
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await activate(action(page, 'confirm.finalize'));
  await expect
    .poll(
      async () =>
        (
          await sql`select status, voting_status from public.change_request where id=${request.id}`
        )[0],
      { timeout: 25_000 }
    )
    .toEqual({ status: 'accepted', voting_status: 'completed' });
  const appliedDesign = await savedDesign();
  expect(appliedDesign.objects).toEqual([request.new_properties.object]);
  expect(Number(appliedDesign.content_revision)).toBe(Number(originalDesign.content_revision) + 1);

  await page.reload({ waitUntil: 'domcontentloaded' });
  const objects = page.locator('[data-action-id="amendments.city-objects.open.menu"]');
  await expect(objects.getByText('1', { exact: true })).toBeVisible({ timeout: 25_000 });
  await expect(objects).toHaveAccessibleName('Objects 1');
  await expect(proposal).toBeHidden();
  await activate(objects);
  await expect(
    page.getByRole('menuitem', { name: /deciduous tree/i }).filter({
      has: page.getByText(request.source_id.slice(0, 6), { exact: true }),
    })
  ).toBeVisible();
});

test('selects, edits, comments on and finalizes city design change requests @nightly @mobile', async ({
  browser,
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(270_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  page.setDefaultTimeout(13_000);
  page.setDefaultNavigationTimeout(65_000);
  const sql = db();
  const roleId = await seedCityVoteRole(sql, e2eRun, seed.amendmentId);
  await sql`update public.amendment_collaborator set role_id=${roleId}
    where amendment_id=${seed.amendmentId} and user_id=${seed.userId}`;
  const reviewer = e2eRun.actor('qa-city-change-request-reader');
  const peer = await openGroupActorPage(browser, reviewer);
  if (isMobile) await peer.page.setViewportSize({ width: 320, height: 740 });
  const process = await seedProcessBranches(sql, e2eRun, seed);
  const design = governanceEntityId(e2eRun, 'qa-city-cr-panel-design');
  const names = ['QA new trees for discussion', 'QA finalizable park trees'];
  const ids = names.map((_, index) => governanceEntityId(e2eRun, `qa-city-cr-panel:${index}`));
  const route = `/amendment/${seed.amendmentId}/citydesign?branch=${process.mainBranchId}`;
  const activate = (item: Locator) => (isMobile ? item.tap() : item.click());
  const card = (target: Page) => action(target, 'close.details').locator('xpath=../..');
  const select = (target: Page, name: string) =>
    action(target, 'select.list-item').filter({ hasText: name });
  const request = async (id: string) =>
    (await sql`select title,status,voting_status from public.change_request where id=${id}`)[0];
  const comment = 'QA review of the proposed trees';
  const expectDetailsWithinViewport = async () => {
    await expect
      .poll(() =>
        card(page).evaluate(element => {
          const { left, right } = element.getBoundingClientRect();
          return left >= 0 && right <= window.innerWidth;
        })
      )
      .toBe(true);
  };
  try {
    await sql`update public.amendment set visibility='public', internal_cr_voting_close_trigger='after_minutes',
      internal_cr_voting_duration_minutes=90 where id=${seed.amendmentId}`;
    await sql`update public.amendment_process_branch set editing_mode='vote_internal' where id=${process.mainBranchId}`;
    await sql`insert into public.amendment_city_design (id,amendment_id,created_by_id,title,design_state)
      values (${design},${seed.amendmentId},${seed.userId},'QA City change requests',${sql.json(createEmptyCityDesignState())})`;
    for (const [index, title] of names.entries()) {
      const object = createPointCityDesignObject({
        id: ids[index],
        type: 'tree',
        point: { x: 10 + index * 10, z: 0 },
      });
      await sql`insert into public.change_request (
        id,amendment_id,process_branch_id,user_id,title,status,voting_status,source_type,source_id,change_type,new_properties,visibility_scope)
        values (${ids[index]},${seed.amendmentId},${process.mainBranchId},${seed.userId},${title},'open','open',
          'city_design_object',${design},'insert',${sql.json({ object })},'public')`;
    }
    await gotoReady(peer.page, route);
    await expect(select(peer.page, names[0])).toBeVisible({ timeout: 25_000 });
    await select(peer.page, names[0]).click();
    await gotoReady(page, route);
    await expect(select(page, names[0])).toBeVisible({ timeout: 25_000 });
    await activate(select(page, names[0]));
    await expect(card(page).getByRole('heading', { name: names[0], exact: true })).toBeVisible();
    await expectDetailsWithinViewport();
    await expect(action(peer.page, 'open.finalize-dialog')).toHaveCount(0);
    await expect(card(peer.page).getByText('Voting Required', { exact: true })).toBeHidden();
    await expect(action(peer.page, 'vote.accept')).toBeHidden();
    await expect(card(page).getByText('Voting Required', { exact: true })).toBeVisible();
    const accept = action(page, 'vote.accept');
    await activate(accept);
    await expect
      .poll(
        async () =>
          (
            await sql`select vote from public.change_request_vote
          where change_request_id=${ids[0]} and user_id=${seed.userId}`
          )[0]?.vote
      )
      .toBe('accept');
    await expect(accept).toHaveAttribute('aria-pressed', 'true');

    const diff = action(page, 'toggle.diff');
    await expect(diff).toHaveAttribute('aria-expanded', 'true');
    await activate(diff);
    await expect(diff).toHaveAttribute('aria-expanded', 'false');
    await activate(diff);
    await expect(diff).toHaveAttribute('aria-expanded', 'true');
    await activate(action(page, 'edit.title'));
    const name = card(page).locator('input:visible');
    await name.fill('QA abandoned change request title');
    await name.press('Escape');
    await expect(card(page).getByRole('heading', { name: names[0], exact: true })).toBeVisible();
    expect(await request(ids[0])).toMatchObject({ title: names[0] });
    const changed = 'QA reviewed north trees';
    await activate(action(page, 'edit.title'));
    await name.fill(changed);
    await name.press('Enter');
    await expect.poll(() => request(ids[0])).toMatchObject({ title: changed });
    await expect(card(peer.page).getByRole('heading', { name: changed, exact: true })).toBeVisible({
      timeout: 25_000,
    });
    await expectDetailsWithinViewport();

    await activate(action(page, 'open.reply'));
    const send = action(page, 'submit.comment');
    await expect(send).toBeDisabled();
    await card(page).getByRole('textbox').fill(comment);
    await activate(send);
    await expect
      .poll(
        async () =>
          (
            await sql`select discussions::text as discussions
      from public.amendment_process_branch where id=${process.mainBranchId}`
          )[0]?.discussions
      )
      .toContain(comment);
    await expect(card(peer.page).getByText(comment, { exact: true })).toBeVisible({
      timeout: 25_000,
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(select(page, changed)).toBeVisible({ timeout: 25_000 });
    await activate(select(page, changed));
    await expect(card(page).getByText(comment, { exact: true })).toBeVisible();
    await expect(accept).toHaveAttribute('aria-pressed', 'true');
    await activate(action(page, 'close.details'));

    await activate(select(page, names[1]));
    const reject = action(page, 'vote.reject');
    await activate(reject);
    await expect(reject).toHaveAttribute('aria-pressed', 'true');
    await expect
      .poll(
        async () =>
          (
            await sql`select vote from public.change_request_vote
          where change_request_id=${ids[1]} and user_id=${seed.userId}`
          )[0]?.vote
      )
      .toBe('reject');
    const finalize = action(page, 'open.finalize-dialog');
    await activate(finalize);
    const confirmation = page.getByRole('alertdialog');
    await expect(confirmation).toBeVisible();
    await activate(confirmation.getByRole('button', { name: 'Cancel', exact: true }));
    await expect(confirmation).toBeHidden();
    expect(await request(ids[1])).toMatchObject({ status: 'open', voting_status: 'open' });
    await activate(finalize);
    await activate(action(page, 'confirm.finalize'));
    await expect
      .poll(() => request(ids[1]), { timeout: 25_000 })
      .toMatchObject({ status: 'rejected', voting_status: 'completed' });
    expect(
      (
        await sql`select design_state->'objects' as objects
      from public.amendment_city_design where id=${design}`
      )[0].objects
    ).toEqual([]);
    await expect(select(page, names[1])).toBeHidden();
    await expect(select(peer.page, names[1])).toBeHidden({ timeout: 25_000 });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(select(page, changed)).toBeVisible({ timeout: 25_000 });
    await expect(select(page, names[1])).toHaveCount(0);
  } finally {
    await peer.close();
  }
});

test('allows an amendment voter to vote without unlocking city design editing @nightly @mobile', async ({
  browser,
  e2eRun,
  isMobile,
  seed,
}) => {
  test.setTimeout(155_000);
  const sql = db();
  const voter = e2eRun.actor('qa-city-change-request-voter');
  const peer = await openGroupActorPage(
    browser,
    voter,
    isMobile ? { hasTouch: true, isMobile: true, viewport: { width: 320, height: 740 } } : undefined
  );
  try {
    const process = await seedProcessBranches(sql, e2eRun, seed);
    const roleId = await seedCityVoteRole(sql, e2eRun, seed.amendmentId);
    const collaboratorId = governanceEntityId(e2eRun, 'city-qa-vote-only-collaborator');
    const requestId = governanceEntityId(e2eRun, 'city-qa-vote-only-proposal');
    const designId = governanceEntityId(e2eRun, 'city-qa-vote-only-design');
    const title = 'QA proposal for an amendment voter';
    await sql`insert into public.amendment_collaborator (id,amendment_id,user_id,role_id,status,visibility,created_at)
      values (${collaboratorId},${seed.amendmentId},${voter.id},${roleId},'active','public',now())`;
    await sql`update public.amendment set internal_cr_voting_close_trigger='after_minutes',
      internal_cr_voting_duration_minutes=90 where id=${seed.amendmentId}`;
    await sql`update public.amendment_process_branch set editing_mode='vote_internal' where id=${process.mainBranchId}`;
    await sql`insert into public.amendment_city_design (id,amendment_id,created_by_id,title,design_state)
      values (${designId},${seed.amendmentId},${seed.userId},'QA voter design',${sql.json(createEmptyCityDesignState())})`;
    const object = createPointCityDesignObject({
      id: requestId,
      type: 'tree',
      point: { x: 10, z: 0 },
    });
    await sql`insert into public.change_request (
      id,amendment_id,process_branch_id,user_id,title,status,voting_status,source_type,source_id,change_type,new_properties,visibility_scope)
      values (${requestId},${seed.amendmentId},${process.mainBranchId},${seed.userId},${title},'open','open',
        'city_design_object',${requestId},'insert',${sql.json({ cityDesignId: designId, object })},'public')`;
    await gotoReady(
      peer.page,
      `/amendment/${seed.amendmentId}/citydesign?branch=${process.mainBranchId}`
    );
    const proposal = action(peer.page, 'select.list-item').filter({ hasText: title });
    await expect(proposal).toBeVisible({ timeout: 25_000 });
    const activate = (item: Locator) => (isMobile ? item.tap() : item.click());
    await activate(proposal);
    await expect(action(peer.page, 'open.finalize-dialog')).toBeHidden();
    await expect(action(peer.page, 'edit.title')).toBeHidden();
    await expect(action(peer.page, 'open.reply')).toBeHidden();
    const vote = action(peer.page, 'vote.abstain');
    await expect(vote).toBeVisible();
    await activate(vote);
    await expect
      .poll(
        async () =>
          (
            await sql`select vote from public.change_request_vote
          where change_request_id=${requestId} and user_id=${voter.id}`
          )[0]?.vote
      )
      .toBe('abstain');
    await peer.page.reload({ waitUntil: 'domcontentloaded' });
    await expect(proposal).toBeVisible({ timeout: 25_000 });
    await activate(proposal);
    await expect(vote).toHaveAttribute('aria-pressed', 'true');
  } finally {
    await peer.close();
  }
});
