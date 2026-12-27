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
  test.setTimeout(300_000);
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
    const accept = collaboratorPage.locator(
      '[data-action-id="amendments.wiki.manage.collaboration"]'
    );
    if (isMobile) await accept.tap();
    else await accept.press('Enter');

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
  } finally {
    await collaboratorContext.close();
    await removeActorAuthState(collaborator);
  }
});
