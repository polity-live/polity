import { expect, test } from './fixtures/test';
import { db } from './fixtures/db';
import { waitForAppReady } from './fixtures/readiness';
import {
  cleanupCommunicationFlow,
  installCommunicationBoundaryFakes,
  seedMessageFlow,
} from './fixtures/domains/communications';

test('finds older messages after sending a reply and reloading @pr @acceptance', async ({
  e2eRun,
  page,
  seed,
}, testInfo) => {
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

    await page.locator('[data-action-id="messages.composer.text.change"]').fill(reply);
    await page.locator('[data-action-id="messages.composer.send"]').click();
    const readReplies = () => db()`
      select id, content from public.message
      where conversation_id = ${fixture.conversationId}::uuid and sender_id = ${seed.userId}::uuid
    `;
    await expect.poll(readReplies).toEqual([{ id: expect.any(String), content: reply }]);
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
