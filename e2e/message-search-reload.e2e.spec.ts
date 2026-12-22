import { expect, test } from './fixtures/test';
import { db } from './fixtures/db';
import { waitForAppReady } from './fixtures/readiness';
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
