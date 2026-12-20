import { readFile } from 'node:fs/promises';
import { createClient } from '@supabase/supabase-js';
import { cleanupCommunicationFlow, seedMessageFlow } from './fixtures/domains/communications';
import { gotoReady, openGroupActorPage } from './fixtures/domains/groups';
import { db } from './fixtures/db';
import { expect, test } from './fixtures/test';

test('shares an image and a document in a direct message and downloads both after reload @nightly @mobile', async ({
  browser,
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(280_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const recipient = e2eRun.actor('message-attachments-recipient');
  const receiver = await openGroupActorPage(
    browser,
    recipient,
    isMobile ? { hasTouch: true, isMobile: true, viewport: { width: 320, height: 740 } } : undefined
  );
  const sql = db();
  const { conversationId } = await seedMessageFlow(e2eRun.prefix, recipient.id, seed.userId);
  const route = `/messages?conversationId=${conversationId}`;
  const run = conversationId.slice(0, 8);
  const image = {
    name: `photo-${run}.png`,
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a6WQAAAAASUVORK5CYII=',
      'base64'
    ),
  };
  const document = {
    name: `agenda-${run}-working-group-schedule-for-the-next-meeting-and-follow-up.txt`,
    mimeType: 'text/plain',
    buffer: Buffer.from('Agenda for the next meeting'),
  };
  const removed = {
    name: `unsent-${run}.txt`,
    mimeType: 'text/plain',
    buffer: Buffer.from('This file is removed before sending'),
  };
  const uploadPath = (file: { name: string }) => `editor-uploads/%-${file.name}`;

  try {
    await gotoReady(page, route);
    const upload = page.getByRole('button', { name: 'Upload files' });
    await expect(upload).toBeEnabled({ timeout: 40_000 });
    const chooser = page.waitForEvent('filechooser');
    if (isMobile) await upload.tap();
    else await upload.press('Enter');
    await (await chooser).setFiles([image, document, removed]);

    const removeButtons = page.locator('[data-action-id="messages.composer.attachment.remove"]');
    await expect(removeButtons).toHaveCount(3, { timeout: 45_000 });
    for (const file of [image, document, removed]) {
      const remove = page.getByRole('button', { name: `Remove ${file.name}`, exact: true });
      await expect(remove).toBeVisible();
      const bounds = await remove.boundingBox();
      const viewport = page.viewportSize();
      if (!bounds || !viewport) throw new Error('Attachment control has no viewport bounds');
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(viewport.width);
    }
    const remove = page.getByRole('button', { name: `Remove ${removed.name}`, exact: true });
    if (isMobile) await remove.tap();
    else await remove.press('Enter');
    await expect(remove).toHaveCount(0);
    const send = page.locator('[data-action-id="messages.composer.send"]');
    await expect(send).toBeEnabled();
    await send.click();

    const stored = async () => {
      const [row] = await sql`select id, context_json
        from public.message where conversation_id=${conversationId} and sender_id=${seed.userId}`;
      return row ?? null;
    };
    await expect.poll(stored, { timeout: 35_000 }).not.toBeNull();
    const sent = await stored();
    if (!sent) throw new Error('Attachment message was not stored');
    const attachments = JSON.parse(sent.context_json);
    expect(attachments.map((item: { title: string }) => item.title)).toEqual([
      image.name,
      document.name,
    ]);

    await gotoReady(receiver.page, route);
    const message = receiver.page.locator(`#message-${sent.id}`);
    await expect(message.getByText(image.name, { exact: true })).toBeVisible({ timeout: 40_000 });
    await receiver.page.reload({ waitUntil: 'domcontentloaded' });
    for (const file of [image, document]) {
      const downloadLink = message.getByRole('link', {
        name: `Download ${file.name}`,
        exact: true,
      });
      await expect(downloadLink).toBeVisible({ timeout: 40_000 });
      const openLink = message.getByRole('link', { name: `Open ${file.name}`, exact: true });
      await expect(openLink).toBeVisible();
      if (file === image) {
        const popup = receiver.page.waitForEvent('popup');
        await openLink.click();
        const preview = await popup;
        try {
          await expect(preview.locator('img')).toHaveJSProperty('naturalWidth', 1);
        } finally {
          await preview.close();
        }
      }
      const download = receiver.page.waitForEvent('download');
      await downloadLink.click();
      const result = await download;
      expect(result.suggestedFilename()).toBe(file.name);
      expect(await readFile(await result.path())).toEqual(file.buffer);
    }
    await expect(message.getByText(removed.name, { exact: true })).toHaveCount(0);
  } finally {
    await receiver.close();
    await cleanupCommunicationFlow({ conversationId });
    const rows = await sql<{ name: string }[]>`select name from storage.objects
      where bucket_id='uploads' and (name like ${uploadPath(image)}
        or name like ${uploadPath(document)} or name like ${uploadPath(removed)})`;
    if (rows.length) {
      const storage = createClient(
        process.env.SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY!
      );
      const { error } = await storage.storage.from('uploads').remove(rows.map(row => row.name));
      expect(error, 'QA attachment cleanup').toBeNull();
    }
  }
});
