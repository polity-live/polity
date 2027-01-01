import { readFile } from 'node:fs/promises';
import type { Locator } from '@playwright/test';

import { expect, test } from './fixtures/test';
import { authenticateActor, removeActorAuthState } from './fixtures/auth';
import { db } from './fixtures/db';
import { waitForAppReady } from './fixtures/readiness';
import { deterministicE2EUuid } from './fixtures/run';
import { openGroupActorPage, seedActiveMembership } from './fixtures/domains/groups';
import { createDocument } from '@/features/communication-studio/logic/templates';
import { legacyDocumentToV3 } from '@/features/communication-studio/logic/v3-adapter';

test('recovers a conflicting Studio draft while keeping another editor’s new frame @nightly @mobile', async ({
  browser,
  context,
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(300_000);
  const narrowViewport = { width: 320, height: 740 };
  if (isMobile) await page.setViewportSize(narrowViewport);
  const activate = (item: Locator) =>
    isMobile ? item.tap({ timeout: 35_000 }) : item.click({ timeout: 35_000 });
  const peer = e2eRun.actor('draft-recovery-peer');
  const peerBrowser = await openGroupActorPage(
    browser,
    peer,
    isMobile ? { viewport: narrowViewport, hasTouch: true, isMobile: true } : undefined
  );
  const sql = db();
  const projectId = deterministicE2EUuid(`${e2eRun.prefix}:draft-recovery-project`);
  const document = legacyDocumentToV3(createDocument('single', 'Saved recovery project'));
  const originalNodeIds = new Set(document.nodes.map(node => node.id));
  const draftTitle = 'Offline title for review';
  const remoteTitle = 'Title saved by the other editor';
  const route = `/group/${seed.groupId}/studio/${projectId}`;
  const readCanonical = async () => {
    const [row] = await sql<{ document: typeof document }[]>`
      select document from studio_state where project_id=${projectId}`;
    return row?.document;
  };

  try {
    const membership = await seedActiveMembership(e2eRun.prefix, seed.groupId, peer.id, 'admin');
    await sql`insert into action_right(id, resource, action, role_id, group_id, created_at)
      select ${crypto.randomUUID()}, 'projects', 'manage', role_id, ${seed.groupId}, now()
      from group_membership_role where group_membership_id=${membership}`;
    await sql.begin(async transaction => {
      await transaction`insert into studio_project(id,owner_id,group_id,title,kind,document_schema_version,created_at,updated_at)
        values(${projectId},${seed.userId},${seed.groupId},${document.title},${document.kind},6,${Date.now()},${Date.now()})`;
      await transaction`insert into studio_state(project_id,document,updated_at)
        values(${projectId},${sql.json(JSON.parse(JSON.stringify(document)))},${Date.now()})`;
    });

    await page.goto(route);
    await peerBrowser.page.goto(route);
    await waitForAppReady(page);
    await waitForAppReady(peerBrowser.page);
    const title = page.locator('header').getByRole('textbox', { name: 'Title', exact: true });
    const peerTitle = peerBrowser.page
      .locator('header')
      .getByRole('textbox', { name: 'Title', exact: true });
    await expect(title).toHaveValue(document.title, { timeout: 40_000 });
    await expect(peerTitle).toBeEnabled({ timeout: 40_000 });

    await context.setOffline(true);
    try {
      await title.fill(draftTitle);
      await expect(title).toHaveValue(draftTitle);

      await peerTitle.fill(remoteTitle);
      await activate(peerBrowser.page.getByRole('button', { name: 'Frame', exact: true }));
      const square = peerBrowser.page.getByRole('menuitem', { name: /square/i });
      await activate(square);
      await expect
        .poll(
          async () => {
            const canonical = await readCanonical();
            return {
              title: canonical?.title,
              hasNewFrame: canonical?.nodes.some(
                node => node.type === 'frame' && !originalNodeIds.has(node.id)
              ),
            };
          },
          { timeout: 45_000 }
        )
        .toEqual({ title: remoteTitle, hasNewFrame: true });
    } finally {
      await context.setOffline(false);
    }

    const canonical = await readCanonical();
    const peerFrame = canonical?.nodes.find(
      node => node.type === 'frame' && !originalNodeIds.has(node.id)
    );
    if (!peerFrame) throw new Error('The peer’s new frame was not saved');
    await expect(page.getByRole('heading', { name: /conflict/i })).toBeVisible({ timeout: 45_000 });
    await activate(page.getByRole('button', { name: 'Collaboration', exact: true }));
    const recover = page.getByRole('button', { name: 'Recover as a new proposal', exact: true });
    await expect.soft(recover).toBeDisabled({ timeout: 1500 });

    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 25_000 }),
      activate(page.getByRole('button', { name: 'Download draft', exact: true })),
    ]);
    const downloadedPath = await download.path();
    if (!downloadedPath) throw new Error('The local draft download is missing');
    expect(JSON.parse(await readFile(downloadedPath, 'utf8')).value.title).toBe(draftTitle);

    await activate(
      peerBrowser.page.locator('[data-action-id="communication-studio.procedure.open-mode"]')
    );
    await activate(peerBrowser.page.getByRole('menuitemradio', { name: /Internal Suggestions/i }));
    await expect(recover).toBeEnabled({ timeout: 45_000 });
    await activate(recover);
    await expect
      .poll(
        async () => {
          const [row] = await sql<{ document: typeof document }[]>`
        select document from canvas_proposal where project_id=${projectId} and owner_id=${seed.userId}
          and title='Recovered draft'`;
          return row?.document?.title;
        },
        { timeout: 40_000 }
      )
      .toBe(draftTitle);
    const [proposal] = await sql<{ document: typeof document }[]>`
      select document from canvas_proposal where project_id=${projectId} and owner_id=${seed.userId}
        and title='Recovered draft'`;
    expect(proposal?.document.nodes.find(node => node.id === peerFrame.id)).toEqual(peerFrame);
    expect(await readCanonical()).toEqual(canonical);
    await expect(page.locator('[data-action-id="studio.proposal.submit"]')).toBeVisible({
      timeout: 45_000,
    });
    await expect(title).toBeEnabled({ timeout: 45_000 });
    await expect(title).toHaveValue(draftTitle);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(page);
    await expect(title).toHaveValue(remoteTitle, { timeout: 40_000 });
    await activate(
      page
        .locator('[data-action-id="studio.proposal.select"]')
        .filter({ hasText: 'Recovered draft' })
    );
    await activate(page.locator('[data-action-id="studio.proposal.edit"]'));
    await expect(title).toHaveValue(draftTitle, { timeout: 40_000 });
  } finally {
    await peerBrowser.close();
    await sql`delete from canvas_receipt where project_id=${projectId}`;
    await sql`delete from canvas_proposal where project_id=${projectId}`;
    await sql`delete from studio_project where id=${projectId}`;
  }
});

test('preserves newer Studio comment drafts when an earlier write finishes @pr @mobile', async ({
  context,
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(240_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const projectId = deterministicE2EUuid(`${e2eRun.prefix}:comment-project`);
  const proposalId = deterministicE2EUuid(`${e2eRun.prefix}:comment-proposal`);
  const ownerId = seed.userId;
  const document = legacyDocumentToV3(createDocument('single', 'Studio comment review'));
  const proposalTitle = 'Review the canvas details';
  const sql = db();
  const snapshot = sql.json(JSON.parse(JSON.stringify(document)));
  const now = Date.now();
  try {
    await sql.begin(async transaction => {
      await transaction`
        insert into studio_project (id, owner_id, title, kind, document_schema_version, created_at, updated_at)
        values (${projectId}, ${ownerId}, ${document.title}, ${document.kind}, 6, ${now}, ${now})
      `;
      await transaction`
        insert into studio_state (project_id, document, updated_at)
        values (${projectId}, ${snapshot}, ${now})
      `;
      await transaction`
        insert into canvas_control (project_id, phase) values (${projectId}, 'suggest_internal')
        on conflict (project_id) do update set phase = excluded.phase
      `;
      await transaction`
        insert into canvas_proposal (
          id, project_id, owner_id, title, base_document, base_revision, base_generation,
          document, state, changes, created_at, updated_at
        )
        select ${proposalId}::uuid, project_id, ${ownerId}::uuid, ${proposalTitle}, ${snapshot}, 0, generation,
               ${snapshot}, 'submitted', '[]'::jsonb, ${now}, ${now}
        from canvas_control where project_id = ${projectId}
      `;
    });

    await page.goto(`/studio/${projectId}`);
    await waitForAppReady(page);
    const acknowledge = page.getByRole('button', { name: /I understand|Verstanden/i });
    if (await acknowledge.isVisible()) await acknowledge.click();
    const proposal = page
      .locator('[data-action-id="studio.proposal.select"]')
      .filter({ hasText: proposalTitle });
    await expect(proposal).toBeVisible({ timeout: 45_000 });
    await proposal.click();

    const comment = page.getByRole('textbox', { name: 'Comment', exact: true });
    const submit = page.getByRole('button', { name: 'Comment', exact: true });
    const initial = 'Check the title spacing';
    const next = 'Compare the mobile preview';
    const readComments = () => sql`
      select body from canvas_comment where proposal_id = ${proposalId} order by created_at, id
    `;
    await comment.fill(initial);
    await context.setOffline(true);
    try {
      await expect(page.getByTestId('connection-status')).toHaveAttribute(
        'data-connection-state',
        'disconnected'
      );
      await submit.click();
      await expect(submit).toBeDisabled();
      await comment.fill(next);
      expect(await readComments()).toEqual([]);
    } finally {
      await context.setOffline(false);
    }

    const article = page.getByRole('article').filter({ hasText: initial });
    await expect(article).toBeVisible({ timeout: 45_000 });
    await expect(submit).toBeEnabled();
    await expect(comment).toHaveValue(next);
    expect(await readComments()).toEqual([{ body: initial }]);

    await article.getByRole('button', { name: 'Edit', exact: true }).click();
    const edit = page.getByRole('textbox', { name: 'Edit comment', exact: true });
    const save = page.locator('[data-action-id="studio.comment.edit.save"]');
    const revision = 'Check the updated title spacing';
    const nextRevision = 'Check the updated title and margins';
    await edit.fill(revision);
    await context.setOffline(true);
    try {
      await expect(page.getByTestId('connection-status')).toHaveAttribute(
        'data-connection-state',
        'disconnected'
      );
      await save.click();
      await expect(save).toBeDisabled();
      await edit.fill(nextRevision);
      expect(await readComments()).toEqual([{ body: initial }]);
    } finally {
      await context.setOffline(false);
    }

    await expect.poll(readComments, { timeout: 45_000 }).toEqual([{ body: revision }]);
    await expect(save).toBeEnabled();
    await expect(edit).toHaveValue(nextRevision);
    await expect(comment).toHaveValue(next);
  } finally {
    await sql`delete from canvas_comment where project_id = ${projectId}`;
    await sql`delete from canvas_receipt where project_id = ${projectId}`;
    await sql`delete from canvas_proposal where project_id = ${projectId}`;
    await sql`delete from studio_project where id = ${projectId}`;
  }
});

for (const personal of [false, true]) {
  test(`${personal ? 'personal' : 'group'} Studio suggests, comments and votes on a canvas change request @pr`, async ({
    browser,
    page,
    seed,
    e2eRun,
  }) => {
    test.setTimeout(180_000);
    const sql = db();
    const reviewer = e2eRun.actor('studio-reviewer');
    const projectId = crypto.randomUUID();
    const origin = new URL(process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:3000');
    if (origin.protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(origin.hostname))
      throw new Error('Studio acceptance requires a local HTTP server');
    const route = personal ? `/studio/${projectId}` : `/group/${seed.groupId}/studio/${projectId}`;
    const document = legacyDocumentToV3(createDocument('single', `${e2eRun.prefix} Studio`));
    const removalTarget = document.nodes.find(node => node.type === 'shape')!;
    removalTarget.name = 'Remove this accent';
    await authenticateActor(browser, reviewer);
    const reviewerContext = await browser.newContext({ storageState: reviewer.storageStatePath });
    const reviewerPage = await reviewerContext.newPage();
    try {
      // The seed's extra member is not a browser actor in this two-member flow.
      await sql`delete from group_membership where group_id=${seed.groupId} and user_id=${seed.extraUserId}`;
      const reviewerMembershipId = await seedActiveMembership(
        e2eRun.prefix,
        seed.groupId,
        reviewer.id,
        'admin'
      );
      await sql`
      insert into action_right(id, resource, action, role_id, group_id, created_at)
      select ${crypto.randomUUID()}, 'projects', 'manage', membership_role.role_id,
        ${seed.groupId}, now()
      from group_membership_role membership_role
      where membership_role.group_membership_id = ${reviewerMembershipId}
    `;
      await sql`insert into studio_project(id,owner_id,group_id,title,kind,document_schema_version,created_at,updated_at) values(${projectId},${e2eRun.actorId},${personal ? null : seed.groupId},${document.title},${document.kind},6,${Date.now()},${Date.now()})`;
      await sql`insert into studio_state(project_id,document,updated_at) values(${projectId},${sql.json(JSON.parse(JSON.stringify(document)))},${Date.now()})`;
      if (personal)
        await sql`insert into studio_project_collaborator(id,project_id,user_id,invited_by_id,status,created_at,updated_at)
      values(${crypto.randomUUID()},${projectId},${reviewer.id},${e2eRun.actorId},'active',${Date.now()},${Date.now()})`;
      await page.goto(route);
      await reviewerPage.goto(route);
      await waitForAppReady(page);
      await waitForAppReady(reviewerPage);
      for (const target of [page, reviewerPage]) {
        const acknowledge = target.getByRole('button', { name: /I understand|Verstanden/i });
        if (await acknowledge.isVisible()) await acknowledge.click();
      }
      const projectTitle = (target: typeof page) =>
        target.getByRole('textbox', { name: 'Title', exact: true });
      await projectTitle(page).fill('Shared group design');
      await expect(projectTitle(reviewerPage)).toHaveValue('Shared group design');
      await expect
        .poll(async () => {
          const [row] =
            await sql`select document->>'title' as title from studio_state where project_id=${projectId}`;
          return row?.title;
        })
        .toBe('Shared group design');

      await page.locator('[data-action-id="communication-studio.procedure.open-mode"]').click();
      await page
        .getByRole('menuitemradio', { name: /Internal Suggestions|Intern.*Vorschl/i })
        .click();
      await expect(page.getByRole('button', { name: 'Internal Suggestions' })).toBeVisible({
        timeout: 15_000,
      });
      await expect(projectTitle(reviewerPage)).toBeDisabled({ timeout: 15_000 });
      await expect(
        page.getByText(
          'The main document is locked during the suggestion phase. You can make changes in proposal drafts.'
        )
      ).toBeVisible();
      await expect(page.getByText('You can view this project.', { exact: true })).toHaveCount(0);
      await reviewerPage
        .locator('[data-action-id="communication-studio.procedure.open-mode"]')
        .click();
      const editingMode = reviewerPage.getByRole('menuitemradio', {
        name: 'Collaborative Editing',
      });
      if (personal) await expect(editingMode).toBeDisabled();
      else await expect(editingMode).toBeEnabled();
      await reviewerPage.keyboard.press('Escape');
      await expect(
        reviewerPage.getByRole('textbox', { name: /Proposal title|Antragstitel/i })
      ).toBeVisible({ timeout: 15_000 });
      await reviewerPage
        .getByRole('textbox', { name: /Proposal title|Antragstitel/i })
        .fill('Clearer Studio title');
      await reviewerPage
        .getByRole('button', { name: /Start proposal|Vorschlag beginnen/i })
        .click();
      await expect(projectTitle(reviewerPage)).toBeEnabled();
      await projectTitle(reviewerPage).fill('Voted group design');
      await reviewerPage.getByRole('button', { name: /^(Layers|Ebenen)$/i }).click();
      await reviewerPage.getByRole('button', { name: 'Remove this accent', exact: true }).click();
      await expect(
        reviewerPage.locator(`[data-studio-layer-id="${removalTarget.id}"]`)
      ).toHaveAttribute('aria-selected', 'true');
      // Close Layers without invoking the canvas Escape shortcut, which clears selection.
      await reviewerPage.getByRole('button', { name: /^(Layers|Ebenen)$/i }).click();
      await expect(reviewerPage.getByRole('tree')).toBeHidden();
      await reviewerPage.keyboard.press('Delete');
      await expect(
        reviewerPage.locator(
          `[data-change-request-tone="remove"][data-change-request-ghost="true"][data-testid$=":${removalTarget.id}"]`
        )
      ).toBeVisible();
      await expect(page.locator('[data-change-request-tone="remove"]')).toHaveCount(0);
      await expect
        .poll(async () => {
          const [row] =
            await sql`select document from canvas_proposal where project_id=${projectId} and state='draft'`;
          return (row?.document as { nodes?: { id: string }[] } | undefined)?.nodes?.some(
            node => node.id === removalTarget.id
          );
        })
        .toBe(false);
      if (await reviewerPage.getByRole('tree').isVisible())
        await reviewerPage.getByRole('button', { name: /^(Layers|Ebenen)$/i }).click();
      await reviewerPage.getByRole('button', { name: 'Frame', exact: true }).click();
      const squareFrame = reviewerPage.getByRole('menuitem', { name: /square/i });
      await expect(squareFrame).toBeEnabled({ timeout: 10_000 });
      await squareFrame.dispatchEvent('click');
      await expect(reviewerPage.locator('div[data-change-request-tone="add"]')).toBeVisible();
      await reviewerPage.getByRole('button', { name: /Submit|Einreichen/i }).click();
      await expect
        .poll(async () => {
          const [row] =
            await sql`select jsonb_array_length(changes) as count from canvas_proposal where project_id=${projectId}`;
          return Number(row?.count ?? 0);
        })
        .toBeGreaterThan(1);
      await expect(
        page
          .locator('[data-action-id="studio.proposal.select"]')
          .filter({ hasText: 'Clearer Studio title' })
      ).toBeVisible();
      await expect(
        page.locator(`[data-change-request-tone="remove"][data-testid$=":${removalTarget.id}"]`)
      ).toBeVisible();
      await page
        .locator('[data-action-id="studio.proposal.select"]')
        .filter({ hasText: 'Clearer Studio title' })
        .click();
      const view = page.getByRole('group', { name: 'View' });
      await expect(view.getByRole('button', { name: 'Difference' })).toHaveAttribute(
        'aria-pressed',
        'true'
      );
      await view.getByRole('button', { name: 'Original' }).click();
      await expect(page.locator('[data-change-request-tone]')).toHaveCount(0);
      await view.getByRole('button', { name: 'Proposal' }).click();
      await expect(page.locator('[data-change-request-tone]')).toHaveCount(0);
      await view.getByRole('button', { name: 'Difference' }).click();
      await expect(
        page.locator(`[data-change-request-tone="remove"][data-testid$=":${removalTarget.id}"]`)
      ).toBeVisible();
      const comment = page.getByRole('textbox', { name: /Comment|Kommentar/i });
      await comment.fill('Looks ready');
      await page.getByRole('button', { name: /^(Comment|Kommentieren)$/i }).click();
      await expect(
        page.getByRole('article').getByText('Looks ready', { exact: true })
      ).toBeVisible();
      await expect(comment).toHaveValue('', { timeout: 30_000 });
      await expect
        .poll(
          async () => {
            const [row] = await sql`
              select count(*)::int as count
              from canvas_comment
              where project_id = ${projectId} and body = 'Looks ready'
            `;
            return row?.count ?? 0;
          },
          { timeout: 30_000 }
        )
        .toBe(1);

      await page.locator('[data-action-id="communication-studio.procedure.open-mode"]').click();
      await page.getByRole('menuitemradio', { name: /Internal Voting|Intern.*Abstimm/i }).click();
      await page.locator('[data-action-id="communication-studio.procedure.vote.accept"]').click();
      await reviewerPage
        .locator('[data-action-id="studio.proposal.select"]')
        .filter({ hasText: 'Clearer Studio title' })
        .click();
      await reviewerPage
        .locator('[data-action-id="communication-studio.procedure.vote.accept"]')
        .click();
      await expect
        .poll(
          async () => {
            const [row] =
              await sql`select state,application from canvas_proposal where project_id=${projectId}`;
            return `${row?.state}:${row?.application}`;
          },
          { timeout: 15_000 }
        )
        .toBe('closed:applied');
      await expect
        .poll(async () => {
          const [row] =
            await sql`select document->>'title' as title from studio_state where project_id=${projectId}`;
          return row?.title;
        })
        .toBe('Voted group design');
      await page.screenshot({
        path: personal
          ? 'output/playwright/studio-personal-procedure.png'
          : 'output/playwright/studio-group-procedure.png',
        fullPage: true,
      });
    } catch (error) {
      await page
        .screenshot({
          path: personal
            ? 'output/playwright/studio-personal-procedure-failure.png'
            : 'output/playwright/studio-group-procedure-failure.png',
          fullPage: true,
        })
        .catch(() => undefined);
      throw error;
    } finally {
      await reviewerContext.close().catch(() => undefined);
      await removeActorAuthState(reviewer).catch(() => undefined);
      await sql`delete from canvas_vote where proposal_id in (select id from canvas_proposal where project_id=${projectId})`;
      await sql`delete from canvas_comment where project_id=${projectId}`;
      await sql`delete from canvas_receipt where project_id=${projectId}`;
      await sql`delete from studio_asset where project_id=${projectId}`;
      await sql`delete from canvas_proposal where project_id=${projectId}`;
      await sql`delete from studio_project where id=${projectId}`;
    }
  });
}
