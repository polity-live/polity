import type { Locator } from '@playwright/test';
import { db } from './fixtures/db';
import { gotoReady, openGroupActorPage } from './fixtures/domains/groups';
import { expect, test } from './fixtures/test';

test('rejects a message request and accepts a new one before exchanging messages @nightly @mobile', async ({
  browser,
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(330_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const activate = (item: Locator) => (isMobile ? item.tap() : item.press('Enter'));
  const recipient = e2eRun.actor('message-request-recipient');
  const handle = `e2e-${recipient.id.slice(0, 8)}`;
  const receiver = await openGroupActorPage(
    browser,
    recipient,
    isMobile ? { hasTouch: true, isMobile: true, viewport: { width: 320, height: 740 } } : undefined
  );
  const sql = db();
  const stored = async () => {
    const [conversation] = await sql`select c.id,c.status
      from public.conversation c
      join public.conversation_participant sender on sender.conversation_id=c.id
      join public.conversation_participant recipient on recipient.conversation_id=c.id
      where c.type='direct' and c.requested_by_id=${seed.userId}
        and sender.user_id=${seed.userId} and recipient.user_id=${recipient.id}`;
    return conversation ?? null;
  };
  const routeOf = (id: string) => `/messages?conversationId=${id}`;
  const senderComposer = page.locator('[data-action-id="messages.composer.text.change"]');
  const receiverComposer = receiver.page.locator(
    '[data-action-id="messages.composer.text.change"]'
  );
  const openNew = page.locator('[data-action-id="messages.conversation.create.open"]');
  const accept = receiver.page.locator('[data-action-id="messages.conversation-request.accept"]');
  const reject = receiver.page.locator('[data-action-id="messages.conversation-request.reject"]');
  const sendRequest = async () => {
    await gotoReady(page, '/messages');
    await expect(openNew).toBeVisible({ timeout: 35_000 });
    await activate(openNew);
    const dialog = page.getByRole('dialog');
    await dialog.locator('[data-action-id="messages.new-conversation.search.change"]').fill(handle);
    const user = dialog
      .locator('[data-action-id="messages.new-conversation.user.select"]')
      .filter({ hasText: `@${handle}` });
    await expect(user).toBeVisible({ timeout: 30_000 });
    await activate(user);
    await expect.poll(stored, { timeout: 35_000 }).toMatchObject({
      id: expect.any(String),
      status: 'pending',
    });
    const conversation = await stored();
    if (!conversation) throw new Error('Pending conversation was not saved');
    await expect(
      page.getByText(/^Waiting for .* to accept your conversation request$/i)
    ).toBeVisible({
      timeout: 35_000,
    });
    await expect(
      page.locator('[data-action-id="messages.conversation-request.accept"]')
    ).toHaveCount(0);
    await expect(senderComposer).toHaveCount(0);
    return String(conversation.id);
  };

  try {
    const declined = await sendRequest();
    await gotoReady(receiver.page, routeOf(declined));
    await expect(reject).toBeVisible({ timeout: 35_000 });
    await expect(receiverComposer).toHaveCount(0);
    await activate(reject);
    await expect.poll(stored, { timeout: 35_000 }).toBeNull();
    await expect(accept).toHaveCount(0, { timeout: 35_000 });
    const waitingForAcceptance = page.getByText(
      /^Waiting for .* to accept your conversation request$/i
    );
    await expect(waitingForAcceptance).toHaveCount(0, { timeout: 35_000 });
    await gotoReady(page, routeOf(declined));
    await expect(openNew).toBeVisible({ timeout: 35_000 });
    await expect(waitingForAcceptance).toHaveCount(0, { timeout: 35_000 });
    await expect(senderComposer).toHaveCount(0);

    const accepted = await sendRequest();
    expect(accepted).not.toBe(declined);
    await gotoReady(receiver.page, routeOf(accepted));
    await expect(accept).toBeVisible({ timeout: 35_000 });
    await activate(accept);
    await expect
      .poll(stored, { timeout: 35_000 })
      .toMatchObject({ id: accepted, status: 'accepted' });
    await expect(receiverComposer).toBeEditable({ timeout: 35_000 });
    const reply = 'Thanks for your message request.';
    await receiverComposer.fill(reply);
    await activate(receiver.page.locator('[data-action-id="messages.composer.send"]'));
    await expect
      .poll(
        async () =>
          Array.from(
            await sql`
      select content from public.message where conversation_id=${accepted} and sender_id=${recipient.id}
    `
          ),
        { timeout: 25_000 }
      )
      .toEqual([{ content: reply }]);

    await gotoReady(page, routeOf(accepted));
    const history = page.getByRole('region', { name: 'Message history' });
    await expect(history.getByText(reply, { exact: true })).toBeVisible({ timeout: 35_000 });
    await expect(senderComposer).toBeEditable();
    await expect(
      page.getByText(/^Waiting for .* to accept your conversation request$/i)
    ).toHaveCount(0);
  } finally {
    await receiver.close();
  }
});
