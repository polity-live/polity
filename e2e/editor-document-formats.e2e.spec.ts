import { readFile } from 'node:fs/promises';
import { db } from './fixtures/db';
import { seedAmendmentDocument } from './fixtures/domains/governance';
import { gotoReady } from './fixtures/domains/groups';
import { expect, test } from './fixtures/test';

test('finds and saves a real account mention @nightly @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(180_000);
  page.setDefaultTimeout(20_000);
  const sql = db();
  const { id: privateUserId } = e2eRun.actor('private-mention-profile');
  const { documentId } = await seedAmendmentDocument(sql, e2eRun, seed, ['Review with']);
  await sql`
    update public."user" set first_name = 'Anika', last_name = 'Mention Fixture'
    where id = ${seed.extraUserId}::uuid;
    insert into public."user" (id, first_name, last_name, visibility)
    values (${privateUserId}::uuid, 'Anika', 'Mention Fixture Private', 'private');
  `;

  await gotoReady(page, `/amendment/${seed.amendmentId}/text`);
  const editor = page.locator('[data-slate-editor="true"][contenteditable="true"]');
  await expect(editor).toContainText('Review with', { timeout: 30_000 });
  await editor.press('End');
  await editor.pressSequentially(' @');
  const search = page.getByRole('combobox', { name: 'Search people to mention' });
  await expect(search).toBeVisible({ timeout: 15_000 });
  await search.fill('Anika Mention');
  const option = page.getByRole('option', { name: /^Anika Mention Fixture\s+@/ });
  await expect(option).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('option', { name: /Fixture Private/ })).toHaveCount(0);
  if (isMobile) {
    await option.tap();
  } else {
    const activeOptionId = await option.getAttribute('id');
    if (!activeOptionId) throw new Error('The mention option has no ID for keyboard navigation');
    await expect(search).toHaveAttribute('aria-activedescendant', activeOptionId);
    await search.press('Enter');
  }
  const selectedMention = editor.locator('[data-slate-value="Anika Mention Fixture"]');
  await expect(selectedMention).toBeVisible();
  await expect
    .poll(
      async () => {
        const [row] =
          await sql`select content::text as content from public.document where id = ${documentId}::uuid`;
        return String(row?.content ?? '');
      },
      { timeout: 30_000 }
    )
    .toContain(seed.extraUserId);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(selectedMention).toBeVisible({ timeout: 30_000 });
});

test('imports Markdown with TeX and HTML, then exports the persisted document @nightly @mobile', async ({
  e2eRun,
  page,
  seed,
}) => {
  test.setTimeout(210_000);
  page.setDefaultTimeout(20_000);
  const sql = db();
  const { documentId } = await seedAmendmentDocument(sql, e2eRun, seed, ['Existing draft']);
  await gotoReady(page, `/amendment/${seed.amendmentId}/text`);
  const editor = page.locator('[data-slate-editor="true"][contenteditable="true"]');
  await expect(editor).toContainText('Existing draft', { timeout: 30_000 });
  const importFile = async (
    type: 'Markdown' | 'HTML',
    name: string,
    mimeType: string,
    text: string
  ) => {
    await editor.press('Control+End');
    await page.getByRole('button', { name: 'Import', exact: true }).click();
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('menuitem', { name: `Import from ${type}`, exact: true }).click();
    await (await chooser).setFiles({ name, mimeType, buffer: Buffer.from(text) });
  };

  await importFile(
    'Markdown',
    'decision.md',
    'text/markdown',
    '# Decision note\n\n**Majority** and $x^2$.\n'
  );
  await expect(editor.getByRole('heading', { name: 'Decision note', exact: true })).toBeVisible();
  await expect(editor.locator('strong')).toContainText('Majority');
  await expect(editor.locator('math annotation')).toHaveText('x^2');

  await importFile(
    'HTML',
    'context.html',
    'text/html',
    '<h2>Background</h2><p><em>Context for the vote</em></p>'
  );
  await expect(editor.getByRole('heading', { name: 'Background', exact: true })).toBeVisible();
  await expect(editor.locator('em')).toContainText('Context for the vote');
  await expect
    .poll(
      async () => {
        const [row] =
          await sql`select content::text as content from public.document where id = ${documentId}::uuid`;
        const content = String(row?.content ?? '');
        return [
          'Existing draft',
          'Decision note',
          'x^2',
          'Background',
          'Context for the vote',
        ].every(value => content.includes(value));
      },
      { timeout: 30_000 }
    )
    .toBe(true);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(editor.getByRole('heading', { name: 'Background', exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await expect(editor.locator('math annotation')).toHaveText('x^2');
  const exportButton = page.getByRole('button', { name: 'Export', exact: true });
  const exportMenu = page
    .getByRole('menu')
    .filter({ has: page.getByRole('menuitem', { name: 'Export as HTML', exact: true }) });
  for (const [type, snippets] of [
    ['Markdown', ['# Decision note', '**Majority**', '$x^2$', '## Background']],
    ['HTML', ['Decision note', '<strong', '<math', 'Background']],
  ] as const) {
    await exportButton.press('Enter');
    const format = exportMenu.getByRole('menuitem', { name: `Export as ${type}`, exact: true });
    await expect(format).toBeVisible();
    const [download] = await Promise.all([page.waitForEvent('download'), format.click()]);
    await expect(exportMenu).toBeHidden();
    const text = await readFile(await download.path(), 'utf8');
    for (const snippet of snippets) expect(text).toContain(snippet);
  }
});
