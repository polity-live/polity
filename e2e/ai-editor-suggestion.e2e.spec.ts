import type { Locator } from '@playwright/test';
import { db } from './fixtures/db';
import { seedAmendmentDocument } from './fixtures/domains/governance';
import { gotoReady } from './fixtures/domains/groups';
import { expect, test } from './fixtures/test';

test.use({ serviceWorkers: 'block' });

test('discards an AI document suggestion and inserts a reviewed suggestion below the selection @nightly @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(215_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const activate = (item: Locator) => (isMobile ? item.tap() : item.click());
  const original = 'The first vote was held.';
  const following = 'The second vote is scheduled.';
  const discarded = 'Draft to discard.';
  const inserted = 'Voting was completed.';
  const sql = db();
  const { documentId } = await seedAmendmentDocument(sql, e2eRun, seed, [original]);
  const paragraphs = [original, following].map(text => ({ type: 'p', children: [{ text }] }));
  await sql`update public.document set content=${sql.json(paragraphs)}::jsonb where id=${documentId}`;
  const sentContexts: string[] = [];

  await page.route('**/api/ai/command', route => {
    const body = route.request().postDataJSON() as {
      messages: { role: string; content: string }[];
    };
    sentContexts.push(
      body.messages
        .filter(message => message.role === 'system')
        .map(message => message.content)
        .join('\n')
    );
    const text = sentContexts.length === 1 ? discarded : inserted;
    const events = [
      { type: 'start', messageId: `assistant-qa-${sentContexts.length}` },
      { type: 'text-start', id: 'text-1' },
      { type: 'text-delta', id: 'text-1', delta: text },
      { type: 'text-end', id: 'text-1' },
      { type: 'finish', finishReason: 'stop' },
    ];
    return route.fulfill({
      headers: { 'Content-Type': 'text/event-stream', 'x-vercel-ai-ui-message-stream': 'v1' },
      body: events.map(event => `data: ${JSON.stringify(event)}\n\n`).join('') + 'data: [DONE]\n\n',
    });
  });

  const content = async () => {
    const [row] =
      await sql`select content::text as content from public.document where id=${documentId}`;
    return String(row?.content ?? '');
  };
  await gotoReady(page, `/amendment/${seed.amendmentId}/text`);
  const editor = page.locator('[data-slate-editor="true"][contenteditable="true"]');
  await expect(editor).toContainText(original, { timeout: 35_000 });
  const toolbarButton = page
    .getByRole('toolbar')
    .getByRole('button', { name: 'AI commands', exact: true });
  await expect.soft(toolbarButton).toBeVisible({ timeout: 2500 });

  const openForSelection = async () => {
    const text = editor.locator('[data-slate-string]').filter({ hasText: original });
    await activate(text);
    await text.evaluate(element => {
      const selection = element.ownerDocument.getSelection();
      const range = element.ownerDocument.createRange();
      range.selectNodeContents(element);
      selection?.removeAllRanges();
      selection?.addRange(range);
    });
    await expect.poll(() => page.evaluate(() => getSelection()?.toString())).toBe(original);
    await expect(
      page.getByRole('toolbar').getByRole('button', { name: 'Ask AI', exact: true })
    ).toBeVisible();
    await activate(toolbarButton);
    await expect(page.getByPlaceholder('Ask AI anything...')).toBeVisible({ timeout: 20_000 });
    await activate(page.getByRole('option', { name: 'Make shorter', exact: true }));
  };

  await openForSelection();
  const discard = page.getByRole('option', { name: 'Discard', exact: true });
  await expect(discard).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(discarded, { exact: true })).toBeVisible();
  expect(await content()).not.toContain(discarded);
  await activate(discard);
  await expect(discard).toHaveCount(0);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(editor).toContainText(original, { timeout: 35_000 });
  await expect(editor).not.toContainText(discarded);

  await openForSelection();
  const insert = page.getByRole('option', { name: 'Insert below', exact: true });
  await expect(insert).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(inserted, { exact: true })).toBeVisible();
  expect(await content()).not.toContain(inserted);
  await activate(insert);
  await expect(editor).toContainText(inserted);
  await expect.poll(content, { timeout: 35_000 }).toContain(inserted);
  const stored = await content();
  expect(stored).toContain(original);
  expect(stored).toContain(following);
  expect(stored).not.toContain(discarded);
  expect(stored.indexOf(original)).toBeLessThan(stored.indexOf(inserted));
  expect(stored.indexOf(inserted)).toBeLessThan(stored.indexOf(following));
  expect(sentContexts).toHaveLength(2);
  for (const context of sentContexts) {
    expect(context).toContain(`<Selection>\n${original}\n</Selection>`);
    expect(context).not.toContain(discarded);
  }
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(editor).toContainText(inserted, { timeout: 35_000 });
  await expect(editor).toContainText(following);
});
