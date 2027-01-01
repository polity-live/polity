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

test('shares live edits in both directions after accepting a collaboration invite @pr @mobile', async ({
  browser,
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(360_000);
  const narrowViewport = { width: 320, height: 740 };
  if (isMobile) await page.setViewportSize(narrowViewport);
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
    ...(isMobile ? { viewport: narrowViewport, isMobile: true, hasTouch: true } : {}),
    storageState: collaborator.storageStatePath,
  });
  const collaboratorPage = await collaboratorContext.newPage();
  const savedContent = async () => {
    const [row] = await sql`select content::text as content from public.document
      where amendment_id = ${seed.amendmentId}::uuid`;
    return String(row?.content ?? '');
  };

  try {
    await collaboratorPage.goto(`/amendment/${seed.amendmentId}`);
    await waitForAppReady(collaboratorPage);
    await expect(collaboratorPage.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(collaboratorPage.locator('[data-entity-visibility="private"]')).toHaveCount(1);
    const accept = collaboratorPage.getByRole('button', { name: 'Accept Invitation', exact: true });
    await expect(accept).toHaveAttribute('data-action-id', 'amendments.wiki.manage.collaboration');
    if (isMobile) await accept.tap();
    else await accept.click();

    await expect
      .poll(
        async () => {
          const rows = await sql`
            select status from public.amendment_collaborator
            where id = ${collaborationId}::uuid
          `;
          return rows[0]?.status ?? null;
        },
        { timeout: 35_000 }
      )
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
    if (isMobile) {
      await ownerEditor.tap();
      await editor.tap();
    }
    await ownerEditor.press(process.platform === 'darwin' ? 'Meta+ArrowUp' : 'Control+Home');
    await expect(ownerEditor).toBeFocused();
    await expect.poll(() => page.evaluate(() => getSelection()?.anchorOffset)).toBe(0);

    await editor.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
    await editor.pressSequentially(editedText);
    await expect(editor).toContainText(editedText);

    await expect(ownerEditor).toContainText(editedText, { timeout: 15_000 });
    await expect(ownerEditor).toBeFocused();
    await expect.poll(() => page.evaluate(() => getSelection()?.anchorOffset)).toBe(0);

    const ownerAddition = 'Owner follow-up: ';
    await ownerEditor.pressSequentially(ownerAddition);
    const finalText = `${ownerAddition}${editedText}`;
    await expect(ownerEditor).toContainText(finalText);
    await expect(editor).toContainText(finalText, { timeout: 30_000 });
    await expect(editor).toBeFocused();
    await expect.poll(savedContent, { timeout: 30_000 }).toContain(finalText);
    await expect(page.getByRole('status').filter({ hasText: 'All changes saved' })).toBeVisible({
      timeout: 30_000,
    });

    for (const [view, content] of [
      [page, ownerEditor],
      [collaboratorPage, editor],
    ] as const) {
      await view.reload({ waitUntil: 'domcontentloaded' });
      await waitForAppReady(view);
      await expect(content).toContainText(finalText);
    }

    await test.step('keeps the saved edit and backs up the conflicting draft', async () => {
      const ownerContext = page.context();
      const ownerDraft = 'Owner draft: ';
      const peerEdit = 'Peer saved edit: ';
      const start = process.platform === 'darwin' ? 'Meta+ArrowUp' : 'Control+Home';
      const versionTitle = 'Recovered owner draft';
      const savedVersion = async () => {
        const [row] = await sql`select document_version.content::text as content
          from public.document_version join public.document
            on document.id = document_version.document_id
          where document.amendment_id = ${seed.amendmentId}::uuid
            and document_version.change_summary = ${versionTitle}`;
        return String(row?.content ?? '');
      };

      await ownerContext.setOffline(true);
      try {
        if (isMobile) await ownerEditor.tap();
        else await ownerEditor.click();
        await ownerEditor.press(start);
        await page.keyboard.insertText(ownerDraft);
        await expect(ownerEditor).toContainText(`${ownerDraft}${finalText}`);

        if (isMobile) await editor.tap();
        await editor.press(start);
        await collaboratorPage.keyboard.insertText(peerEdit);
        await expect.poll(savedContent, { timeout: 35_000 }).toContain(`${peerEdit}${finalText}`);
      } finally {
        await ownerContext.setOffline(false);
      }

      await expect(
        page.getByRole('status').filter({ hasText: 'A newer version was saved' })
      ).toContainText('Save it as a version before reloading.', { timeout: 35_000 });
      await expect(ownerEditor).toContainText(`${ownerDraft}${finalText}`);
      expect(await savedContent()).not.toContain(ownerDraft);

      const beforeUnload = () =>
        page.waitForEvent('dialog', { predicate: modal => modal.type() === 'beforeunload' });
      const cancelReload = beforeUnload();
      await page.evaluate(() => {
        window.setTimeout(() => window.location.reload(), 100);
      });
      await (await cancelReload).dismiss();
      await expect(ownerEditor).toContainText(`${ownerDraft}${finalText}`);

      const openVersion = page.locator('[data-action-id="editor.version.create.open"]');
      if (isMobile) await openVersion.tap();
      else await openVersion.press('Enter');
      const dialog = page.getByRole('dialog', { name: 'Create Version', exact: true });
      await dialog.getByRole('textbox').fill(versionTitle);
      const saveVersion = dialog.locator('[data-action-id="editor.version.create.submit"]');
      if (isMobile) await saveVersion.tap();
      else await saveVersion.press('Enter');
      await expect(dialog).toBeHidden({ timeout: 35_000 });
      await expect.poll(savedVersion, { timeout: 30_000 }).toContain(`${ownerDraft}${finalText}`);
      expect(await savedContent()).toContain(`${peerEdit}${finalText}`);

      const permitReload = beforeUnload().then(modal => modal.accept());
      await Promise.all([permitReload, page.reload({ waitUntil: 'domcontentloaded' })]);
      await waitForAppReady(page);
      await expect(ownerEditor).toContainText(`${peerEdit}${finalText}`);
      const openHistory = page.locator('[data-action-id="editor.version.history.open"]');
      if (isMobile) await openHistory.tap();
      else await openHistory.press('Enter');
      await expect(
        page
          .getByRole('dialog', { name: 'Version History' })
          .getByText(versionTitle, { exact: true })
      ).toBeVisible({ timeout: 30_000 });
    });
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
