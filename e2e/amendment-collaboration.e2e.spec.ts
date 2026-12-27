import { expect, test } from './fixtures/test';
import { db } from './fixtures/db';
import { removeActorAuthState } from './fixtures/auth';
import { waitForAppReady } from './fixtures/readiness';
import {
  authenticateGovernanceActor,
  governanceActors,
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
