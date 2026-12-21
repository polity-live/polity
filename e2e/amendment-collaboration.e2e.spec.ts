import { expect, test } from './fixtures/test';
import { gotoReady, openGroupActorPage } from './fixtures/domains/groups';
import { db } from './fixtures/db';
import { removeActorAuthState } from './fixtures/auth';
import { waitForAppReady } from './fixtures/readiness';
import {
  authenticateGovernanceActor,
  governanceActors,
  governanceEntityId,
  inviteAmendmentCollaborator,
  seedAmendmentDocument,
} from './fixtures/domains/governance';

test('invites a collaborator, edits as the second actor, and shares the change @pr', async ({
  browser,
  e2eRun,
  page,
  seed,
}) => {
  test.setTimeout(240_000);
  const sql = db();
  const actors = governanceActors(e2eRun);
  const collaborator = await authenticateGovernanceActor(browser, actors, 'collaborator');
  await seedAmendmentDocument(sql, e2eRun, seed, [`${e2eRun.prefix} original document`]);
  const collaborationId = await inviteAmendmentCollaborator(sql, e2eRun, seed, collaborator);
  await sql`
    update public.amendment
    set visibility = 'private', updated_at = now()
    where id = ${seed.amendmentId}::uuid
  `;
  const collaboratorContext = await browser.newContext({
    storageState: collaborator.storageStatePath,
  });
  const collaboratorPage = await collaboratorContext.newPage();

  try {
    await collaboratorPage.goto(`/amendment/${seed.amendmentId}`);
    await waitForAppReady(collaboratorPage);
    await expect(collaboratorPage.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(collaboratorPage.locator('[data-entity-visibility="private"]')).toHaveCount(1);
    await collaboratorPage
      .locator('[data-action-id="amendments.wiki.manage.collaboration"]')
      .click();

    await expect
      .poll(async () => {
        const rows = await sql`
          select status from public.amendment_collaborator
          where id = ${collaborationId}::uuid
        `;
        return rows[0]?.status ?? null;
      })
      .toMatch(/^(active|collaborator|member)$/);

    // Keep the namespace literal: the editor intentionally autoformats "--".
    const editedText = `${e2eRun.prefix.replaceAll('--', '-')} collaboratively edited document`;
    await collaboratorPage.goto(`/amendment/${seed.amendmentId}/text`);
    await waitForAppReady(collaboratorPage);
    const editor = collaboratorPage.locator('[data-slate-editor="true"][contenteditable="true"]');
    await expect(editor).toBeEditable();
    // Wait for the persisted document to replace the editor's initial empty value.
    // Starting a selection before hydration can move the caret during typing.
    const originalText = `${e2eRun.prefix} original document`;
    await expect(editor).toContainText(originalText);

    await page.goto(`/amendment/${seed.amendmentId}/text`);
    await waitForAppReady(page);
    const ownerEditor = page.locator('[data-slate-editor="true"][contenteditable="true"]');
    await expect(ownerEditor).toContainText(originalText);
    await ownerEditor.press('Home');
    await expect(ownerEditor).toBeFocused();

    await editor.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
    await editor.pressSequentially(editedText);
    await expect(editor).toContainText(editedText);

    await expect
      .poll(
        async () => {
          const rows = await sql`
          select content::text as content
          from public.document
          where amendment_id = ${seed.amendmentId}::uuid
        `;
          return String(rows[0]?.content ?? '');
        },
        { timeout: 30_000 }
      )
      .toContain(editedText);

    await expect(ownerEditor).toContainText(editedText, { timeout: 15_000 });
    await expect(ownerEditor).toBeFocused();
    await expect.poll(() => page.evaluate(() => getSelection()?.anchorOffset)).toBe(0);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(page);
    await expect(ownerEditor).toContainText(editedText);
  } finally {
    await collaboratorContext.close();
    await removeActorAuthState(collaborator);
  }
});

test('invites a collaborator through the directory and removes private amendment access @pr @mobile', async ({
  browser,
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(240_000);
  const sql = db();
  const member = e2eRun.actor('amendment-invitee');
  const handle = 'e2e-' + member.id.slice(0, 8);
  const roleId = governanceEntityId(e2eRun, 'invitable-collaborator-role');
  const viewId = governanceEntityId(e2eRun, 'invited-amendment-view-right');
  const editId = governanceEntityId(e2eRun, 'invited-amendment-edit-right');
  const secretText = 'Members-only amendment drafting notes.';
  await seedAmendmentDocument(sql, e2eRun, seed, [secretText]);
  await sql`
    update public.amendment set visibility = 'private' where id = ${seed.amendmentId}::uuid;
    insert into public.role (id, name, scope, amendment_id, assignment_mode, visibility)
    values (${roleId}::uuid, 'Collaborator', 'amendment', ${seed.amendmentId}::uuid, 'assigned', 'public');
    insert into public.action_right (id, resource, action, role_id, amendment_id)
    values
      (${viewId}::uuid, 'amendments', 'view', ${roleId}::uuid, ${seed.amendmentId}::uuid),
      (${editId}::uuid, 'documents', 'update', ${roleId}::uuid, ${seed.amendmentId}::uuid);
  `;
  const actor = await openGroupActorPage(
    browser,
    member,
    isMobile ? { hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } } : undefined
  );
  const amendmentPath = `/amendment/${seed.amendmentId}`;
  const textPath = amendmentPath + '/text';
  const collaboration = async () => {
    const [row] = await sql`
      select status, role_id from public.amendment_collaborator
      where amendment_id = ${seed.amendmentId}::uuid and user_id = ${member.id}::uuid
    `;
    return row ?? null;
  };
  const assertPrivateAmendment = () =>
    expect(actor.page).toHaveURL(
      url => url.pathname === '/unauthorized' && url.searchParams.get('reason') === 'private',
      { timeout: 30_000 }
    );
  try {
    await actor.page.goto(textPath, { waitUntil: 'domcontentloaded' });
    await assertPrivateAmendment();

    await gotoReady(page, amendmentPath + '/collaborators');
    await page.locator('[data-action-id="amendments.collaborators.open.invite-dialog"]').click();
    const inviteDialog = page.locator('[data-slot="management-dialog-content"]');
    await inviteDialog.getByRole('textbox', { name: /search/i }).fill(handle);
    await inviteDialog.locator(`[data-typeahead-entity-id="${member.id}"]:visible`).click();
    await inviteDialog.locator('[data-action-id="amendments.collaborators.submit.invite"]').click();
    await expect.poll(collaboration, { timeout: 30_000 }).toMatchObject({
      status: 'invited',
      role_id: roleId,
    });
    await expect(inviteDialog).toBeHidden();

    await gotoReady(actor.page, amendmentPath);
    const accept = actor.page.locator('[data-action-id="amendments.wiki.manage.collaboration"]');
    await expect(accept).toHaveAccessibleName(/accept.*invitation/i);
    await accept.click();
    await expect
      .poll(async () => (await collaboration())?.status, { timeout: 30_000 })
      .toMatch(/^(active|collaborator|member)$/);
    await gotoReady(actor.page, textPath);
    const editor = actor.page.locator('[data-slate-editor="true"]');
    await expect(editor).toContainText(secretText);
    await expect(editor).toBeEditable();

    const row = page.getByRole('row').filter({ hasText: handle });
    await row.locator('[data-action-id="groups.members.active.remove"]').click();
    await expect.poll(collaboration, { timeout: 30_000 }).toBeNull();
    await expect(row).toHaveCount(0);
    await actor.page.goto(textPath, { waitUntil: 'domcontentloaded' });
    await assertPrivateAmendment();
    await expect(editor).toHaveCount(0);
    await expect(actor.page.getByText(secretText, { exact: true })).toHaveCount(0);
  } finally {
    await actor.close();
  }
});
