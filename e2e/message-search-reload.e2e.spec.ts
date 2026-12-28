import AxeBuilder from '@axe-core/playwright';
import { ARIA_KAI_USER_ID } from '../src/features/assistant/constants';
import { expect, test } from './fixtures/test';
import { db, rejectFixtureWrites } from './fixtures/db';
import { holdZeroSubscription, waitForAppReady } from './fixtures/readiness';
import {
  cleanupCommunicationFlow,
  installCommunicationBoundaryFakes,
  seedMessageFlow,
} from './fixtures/domains/communications';

test('finds older messages after sending a reply and reloading @pr @mobile @acceptance', async ({
  e2eRun,
  page,
  seed,
}, testInfo) => {
  test.setTimeout(180_000);
  await installCommunicationBoundaryFakes(page);
  const fixture = await seedMessageFlow(e2eRun.prefix, seed.extraUserId, seed.userId);
  const reply = 'A newer reply in the conversation';
  try {
    await page.goto('/messages');
    await waitForAppReady(page);
    const search = page.locator('[data-action-id="messages.conversation.search.change"]');
    await expect(search).toBeVisible();
    await search.fill(fixture.content);
    const matchingConversation = page.locator('[data-action-id="messages.conversation.select"]');
    await expect(matchingConversation).toHaveCount(1);
    await matchingConversation.click();
    const persistedMessage = page.getByText(fixture.content, { exact: true });
    await expect(persistedMessage).toBeVisible();

    const composer = page.locator('[data-action-id="messages.composer.text.change"]');
    await composer.fill(reply);
    await page.locator('[data-action-id="messages.composer.send"]').click();
    await expect(composer).toHaveValue('', { timeout: 60_000 });
    const readReplies = () => db()`
      select id, content from public.message
      where conversation_id = ${fixture.conversationId}::uuid and sender_id = ${seed.userId}::uuid
    `;
    await expect
      .poll(readReplies, { timeout: 30_000 })
      .toEqual([{ id: expect.any(String), content: reply }]);
    const [storedReply] = await readReplies();

    await page.reload();
    await waitForAppReady(page);
    const persistedReply = page
      .locator(`#message-${storedReply.id}`)
      .getByText(reply, { exact: true });
    await expect(persistedReply).toBeVisible();
    if (testInfo.project.use.isMobile) {
      await page.locator('[data-action-id="messages.conversation.back"]').click();
    }
    await expect(search).toBeVisible();
    await search.fill('No matching message in this test');
    await expect(matchingConversation).toHaveCount(0);
    await search.fill(fixture.content);
    await expect(matchingConversation).toHaveCount(1);
    await matchingConversation.click();
    await expect(persistedMessage).toBeVisible();
    await expect(persistedReply).toBeVisible();
  } finally {
    await cleanupCommunicationFlow({ conversationId: fixture.conversationId });
  }
});

test('keeps the loading conversation list keyboard-accessible and names assistant images @pr @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(155_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const { conversationId, content } = await seedMessageFlow(
    e2eRun.prefix,
    ARIA_KAI_USER_ID,
    seed.userId
  );
  const subscription = await holdZeroSubscription(page, 'messages.conversationsWithRelations');
  const list = page.getByRole('region', { name: 'Conversations' });
  const history = page.getByRole('region', { name: 'Message history' });
  try {
    await page.goto('/messages');
    await expect.poll(subscription.pending, { timeout: 45_000 }).toBeGreaterThan(0);
    await expect(list.locator('[data-slot="conversation-list-skeleton"]')).toBeVisible({
      timeout: 45_000,
    });
    const all = page.getByRole('button', { name: 'All', exact: true });
    const ai = page.getByRole('button', { name: 'AI', exact: true });
    await expect(all).toHaveAttribute('aria-pressed', 'true');
    await ai.press('Tab');
    await expect(list).toBeFocused();

    subscription.release();
    await expect(list.locator('[data-slot="conversation-list-skeleton"]')).toHaveCount(0, {
      timeout: 45_000,
    });
    if (isMobile) await ai.tap();
    else await ai.press('Enter');
    await expect(ai).toHaveAttribute('aria-pressed', 'true');
    await expect(all).toHaveAttribute('aria-pressed', 'false');
    await page.locator('[data-action-id="messages.conversation.search.change"]').fill(content);
    const result = list.locator('[data-action-id="messages.conversation.select"]');
    await expect(result).toHaveCount(1);
    await expect(result.getByRole('img')).toHaveCount(0);
    if (isMobile) await result.tap();
    else await result.press('Enter');

    await expect(history.getByText(content, { exact: true })).toBeVisible();
    if (isMobile) {
      const back = page.locator('[data-action-id="messages.conversation.back"]');
      await expect(back).toBeFocused();
      await back.press('Enter');
      await expect(result).toBeFocused();
      await expect(history).toHaveCount(0);
      await result.press('Enter');
      await expect(back).toBeFocused();
    } else {
      await expect(result).toBeFocused();
    }
    await expect(history.getByRole('img', { name: /Aria.*Kai/ })).toBeVisible();
    await expect(history).toHaveAttribute('tabindex', '0');
    const { violations } = await new AxeBuilder({ page })
      .include('[role="region"][aria-label="Message history"]')
      .withRules(['image-alt'])
      .analyze();
    expect(violations).toEqual([]);
  } finally {
    subscription.release();
    await cleanupCommunicationFlow({ conversationId });
  }
});

test('keeps the message and attachment after a rejected send and saves them once on retry @pr @mobile', async ({
  context,
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(240_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const { conversationId, content } = await seedMessageFlow(
    e2eRun.prefix,
    seed.extraUserId,
    seed.userId
  );
  const sql = db();
  let removeRejection: Awaited<ReturnType<typeof rejectFixtureWrites>> | undefined;
  const readReplies = () => sql`
    select id, content, context_json
    from public.message
    where conversation_id = ${conversationId}::uuid and sender_id = ${seed.userId}::uuid
  `;
  const draft = 'A message that needs a second send attempt';
  const filename = 'decision-note.txt';
  const history = page.getByRole('region', { name: 'Message history' });
  const composer = page.locator('[data-action-id="messages.composer.text.change"]');
  const send = page.locator('[data-action-id="messages.composer.send"]');
  const removeAttachment = page.getByRole('button', { name: `Remove ${filename}`, exact: true });
  const activate = () => (isMobile ? send.tap() : send.press('Enter'));

  try {
    await page.route(`**/storage/v1/object/uploads/editor-uploads/*-${filename}`, route => {
      const path = new URL(route.request().url()).pathname.split('/object/')[1];
      return route.fulfill({
        headers: { 'access-control-allow-origin': '*' },
        json: { Id: filename, Key: path },
      });
    });
    await page.goto(`/messages?conversationId=${conversationId}`);
    await waitForAppReady(page);
    await expect(history.getByText(content, { exact: true })).toBeVisible();
    const upload = page.getByRole('button', { name: 'Upload files' });
    const chooser = page.waitForEvent('filechooser');
    if (isMobile) await upload.tap();
    else await upload.press('Enter');
    await (
      await chooser
    ).setFiles({
      name: filename,
      mimeType: 'text/plain',
      buffer: Buffer.from('A note attached to the draft'),
    });
    await expect(removeAttachment).toBeVisible();
    await composer.fill(draft);

    removeRejection = await rejectFixtureWrites('message', conversationId, [
      { column: 'conversation_id', value: conversationId },
      { column: 'sender_id', value: seed.userId },
    ]);

    await context.setOffline(true);
    try {
      await expect(page.getByTestId('connection-status')).toHaveAttribute(
        'data-connection-state',
        'disconnected'
      );
      await activate();
      await expect(send).toBeDisabled();
      await expect(composer).toHaveValue(draft);
      await expect(removeAttachment).toBeVisible();
      expect(await readReplies()).toEqual([]);
    } finally {
      await context.setOffline(false);
    }

    await expect(page.getByText('Failed to send message', { exact: true })).toBeVisible({
      timeout: 45_000,
    });
    await expect(send).toBeEnabled();
    await expect(composer).toHaveValue(draft);
    await expect(removeAttachment).toBeEnabled();
    await expect(history.getByText(draft, { exact: true })).toHaveCount(0);
    expect(await readReplies()).toEqual([]);

    await removeRejection();
    removeRejection = undefined;
    await activate();
    await expect(composer).toHaveValue('', { timeout: 45_000 });
    await expect(removeAttachment).toHaveCount(0);
    await expect
      .poll(readReplies, { timeout: 30_000 })
      .toEqual([{ id: expect.any(String), content: draft, context_json: expect.any(String) }]);
    const [stored] = await readReplies();
    expect(JSON.parse(stored.context_json)).toEqual([
      expect.objectContaining({ title: filename, entityType: 'document' }),
    ]);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(page);
    await expect(history.getByText(draft, { exact: true })).toBeVisible();
    await expect(history.getByRole('link', { name: `Download ${filename}` })).toBeVisible();
  } finally {
    try {
      await removeRejection?.();
    } finally {
      await cleanupCommunicationFlow({ conversationId });
    }
  }
});

test('keeps in-flight uploads out of another direct-message draft @pr @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(180_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const first = await seedMessageFlow(e2eRun.prefix, seed.extraUserId, seed.userId);
  const second = await seedMessageFlow(`${e2eRun.prefix}-second`, seed.extraUserId, seed.userId);
  const oldFile = 'previous-direct-draft.txt';
  const newFile = 'current-direct-draft.txt';
  const pauseUpload = () => {
    let release!: () => void;
    const pending = new Promise<void>(resolve => {
      release = resolve;
    });
    return { pending, release };
  };
  const oldUpload = pauseUpload();
  const newUpload = pauseUpload();
  const uploadPath = (file: string) => `**/storage/v1/object/uploads/editor-uploads/*-${file}`;
  const upload = page.getByRole('button', { name: 'Upload files', exact: true });
  const history = page.getByRole('region', { name: 'Message history' });
  const removeAttachment = page.locator('[data-action-id="messages.composer.attachment.remove"]');

  const startUpload = async (name: string) => {
    const pending = page.waitForRequest(uploadPath(name));
    const chooser = page.waitForEvent('filechooser');
    if (isMobile) await upload.tap();
    else await upload.press('Enter');
    await (await chooser).setFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(name) });
    await pending;
    await expect(upload).toBeDisabled();
  };

  try {
    for (const [file, response] of [
      [oldFile, oldUpload],
      [newFile, newUpload],
    ] as const) {
      await page.route(uploadPath(file), async route => {
        await response.pending;
        const key = new URL(route.request().url()).pathname.split('/object/')[1];
        await route.fulfill({
          headers: { 'access-control-allow-origin': '*' },
          json: { Id: file, Key: key },
        });
      });
    }
    await page.goto(`/messages?conversationId=${first.conversationId}`);
    await waitForAppReady(page);
    await expect(history.getByText(first.content, { exact: true })).toBeVisible({
      timeout: 45_000,
    });
    await startUpload(oldFile);

    if (isMobile) await page.locator('[data-action-id="messages.conversation.back"]').tap();
    await page
      .locator('[data-action-id="messages.conversation.search.change"]')
      .fill(second.content);
    const match = page.locator('[data-action-id="messages.conversation.select"]');
    await expect(match).toHaveCount(1);
    if (isMobile) await match.tap();
    else await match.press('Enter');
    await expect(history.getByText(second.content, { exact: true })).toBeVisible({
      timeout: 45_000,
    });
    await expect(upload).toBeEnabled();
    await startUpload(newFile);

    const oldResponse = page.waitForResponse(uploadPath(oldFile));
    oldUpload.release();
    expect(await (await oldResponse).finished()).toBeNull();
    await expect(page.getByText(new RegExp(`Uploading.*${newFile}`))).toBeVisible();
    await expect(upload).toBeDisabled();
    newUpload.release();
    await expect(removeAttachment).toHaveCount(1);
    await expect(removeAttachment).toHaveAccessibleName(`Remove ${newFile}`);
    await expect(upload).toBeEnabled();
  } finally {
    oldUpload.release();
    newUpload.release();
    await cleanupCommunicationFlow({ conversationId: first.conversationId });
    await cleanupCommunicationFlow({ conversationId: second.conversationId });
  }
});

test('reads paginated history and follows new messages without carrying the indicator between chats @pr @mobile', async ({
  e2eRun,
  page,
  seed,
}, testInfo) => {
  test.setTimeout(240_000);
  if (testInfo.project.use.isMobile) await page.setViewportSize({ width: 320, height: 740 });
  await installCommunicationBoundaryFakes(page);
  const first = await seedMessageFlow(e2eRun.prefix, seed.extraUserId, seed.userId);
  const second = await seedMessageFlow(`${e2eRun.prefix}-second`, seed.extraUserId, seed.userId);
  const sql = db();
  const oldest = 'Paginated message 1';
  const incoming = 'A message received while reading history';
  try {
    await sql`
      insert into public.message (id, conversation_id, sender_id, content, is_read, created_at, updated_at)
      select gen_random_uuid(), ${first.conversationId}::uuid, ${seed.extraUserId}::uuid,
             'Paginated message ' || message_number, true,
             now() - (120 - message_number) * interval '1 minute', now()
      from generate_series(1, 110) as message_number
    `;

    await page.goto(`/messages?conversationId=${first.conversationId}`);
    await waitForAppReady(page);
    const history = page.getByRole('region', { name: 'Message history' });
    const indicator = page.locator('[data-action-id="messages.conversation.new-messages.scroll"]');
    await expect(history.getByText(first.content, { exact: true })).toBeInViewport();

    const oldestMessage = history.getByText(oldest, { exact: true });
    const scrollToOldestMessage = async () => {
      await expect
        .poll(
          async () => {
            await history.evaluate(element => element.scrollBy(0, -element.clientHeight));
            return oldestMessage.evaluateAll(elements =>
              elements.some(element => {
                const viewport = element.closest('[role="region"]')?.getBoundingClientRect();
                const message = element.getBoundingClientRect();
                return Boolean(
                  viewport && message.bottom > viewport.top && message.top < viewport.bottom
                );
              })
            );
          },
          { timeout: 60_000, intervals: [150, 300] }
        )
        .toBe(true);
      await expect(oldestMessage).toBeInViewport();
    };
    await expect(oldestMessage).toHaveCount(0);
    await scrollToOldestMessage();

    await sql`
      insert into public.message (id, conversation_id, sender_id, content, is_read, created_at, updated_at)
      values (gen_random_uuid(), ${first.conversationId}::uuid, ${seed.extraUserId}::uuid,
              ${incoming}, false, now(), now())
    `;
    await expect(indicator).toHaveAccessibleName('New messages', { timeout: 30_000 });
    await expect(oldestMessage).toBeInViewport();
    if (testInfo.project.use.isMobile) await indicator.tap();
    else await indicator.press('Enter');
    await expect(history.getByText(incoming, { exact: true })).toBeInViewport({ timeout: 30_000 });
    await expect(indicator).toBeHidden();
    await expect(history).toBeFocused();

    await scrollToOldestMessage();
    await sql`
      insert into public.message (id, conversation_id, sender_id, content, is_read, created_at, updated_at)
      values (gen_random_uuid(), ${first.conversationId}::uuid, ${seed.extraUserId}::uuid,
              'A second message received while reading history', false, now(), now())
    `;
    await expect(indicator).toBeVisible({ timeout: 30_000 });
    if (testInfo.project.use.isMobile) {
      await page.locator('[data-action-id="messages.conversation.back"]').click();
    }

    const search = page.locator('[data-action-id="messages.conversation.search.change"]');
    await search.fill(second.content);
    const matchingConversation = page.locator('[data-action-id="messages.conversation.select"]');
    await expect(matchingConversation).toHaveCount(1);
    await matchingConversation.click();
    await expect(history.getByText(second.content, { exact: true })).toBeInViewport();
    await expect(history).toHaveCount(1);
    await expect(history.getByText(oldest, { exact: true })).toHaveCount(0);
    await expect(indicator).toBeHidden();
  } finally {
    await cleanupCommunicationFlow({ conversationId: first.conversationId });
    await cleanupCommunicationFlow({ conversationId: second.conversationId });
  }
});
