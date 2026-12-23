import { expect, test } from './fixtures/test';
import { db } from './fixtures/db';
import { waitForAppReady } from './fixtures/readiness';
import { cleanupCommunicationFlow, seedMessageFlow } from './fixtures/domains/communications';
import { ARIA_KAI_USER_ID } from '../src/features/assistant/constants';

test.use({ serviceWorkers: 'block' });

test('announces assistant activity and exposes real tool details during the stream @nightly @mobile', async ({
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(155_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const language = isMobile ? 'de' : 'en';
  await db()`update public.user_preference set language = ${language} where user_id = ${seed.userId}`;
  await page.route('**/api/ai/catalog', route =>
    route.fulfill({
      json: {
        models: [
          {
            provider: 'openrouter',
            id: 'openrouter/free',
            label: 'Local QA model',
            source: 'app',
            free: true,
            supports_reasoning_effort: false,
            supports_tools: true,
            context_window: 8192,
          },
        ],
      },
    })
  );
  // Hold each phase until the UI has rendered it. Playwright's route fulfillment buffers bodies.
  await page.addInitScript(() => {
    const fetchFromNetwork = window.fetch.bind(window);
    window.fetch = (input, init) => {
      if (input !== '/api/ai/chat' || init?.method !== 'POST') return fetchFromNetwork(input, init);

      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          const encoder = new TextEncoder();
          const receive = (entry: Event) => {
            const event = (entry as CustomEvent<Record<string, unknown> | null>).detail;
            if (event) controller.enqueue(encoder.encode(JSON.stringify(event) + '\n'));
            else {
              window.removeEventListener('qa:assistant-stream', receive);
              controller.close();
            }
          };
          window.addEventListener('qa:assistant-stream', receive);
          document.documentElement.dataset.qaAssistantStream = 'ready';
        },
      });
      return Promise.resolve(
        new Response(stream, { headers: { 'content-type': 'application/x-ndjson' } })
      );
    };
  });

  const emit = (detail: Record<string, unknown> | null) =>
    page.evaluate(
      detail => window.dispatchEvent(new CustomEvent('qa:assistant-stream', { detail })),
      detail
    );
  await page.goto('/messages?openAriaKai=true', { waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  await expect(page.locator('html')).toHaveAttribute('lang', language, { timeout: 25_000 });
  const history = page.getByRole('region', {
    name: isMobile ? 'Nachrichtenverlauf' : 'Message history',
  });
  const send = page.locator('[data-action-id="messages.assistant.send"]');
  await page
    .locator('[data-action-id="messages.assistant.prompt.change"]')
    .fill('Find the help page.');
  await expect(send).toBeEnabled({ timeout: 40_000 });
  await send.click();
  await expect(page.locator('html')).toHaveAttribute('data-qa-assistant-stream', 'ready', {
    timeout: 30_000,
  });

  const activity = history.locator('[data-action-id="messages.assistant.activity.toggle"]');
  const status = history.getByRole('status');
  await expect(activity).toHaveCount(0);
  await expect(status).toHaveText(isMobile ? /denkt nach/ : /is thinking/);
  await emit({ type: 'compression-start' });
  await expect(status).toHaveText(isMobile ? /komprimiert/ : /is compressing/);
  await expect(activity).toHaveCount(0);
  await emit({ type: 'tool-call-delta' });
  await expect(status).toHaveText(isMobile ? /verwendet ein Werkzeug/ : /is using a tool/);
  await expect(activity).toHaveCount(0);

  await emit({ type: 'tool-call', toolName: 'read_polity_docs', args: { query: 'help' } });
  const name = isMobile ? 'Verwendet Polity-Dokumentation …' : 'Using Polity Docs…';
  await expect(status).toHaveText(name);
  await expect(activity).toHaveAccessibleName(name);
  await expect(activity).toHaveAttribute('aria-expanded', 'false');
  const preview = history.getByText('read_polity_docs(query: "help")', { exact: true });
  if (isMobile) await activity.tap({ timeout: 10_000 });
  else await activity.press('Enter', { timeout: 10_000 });
  await expect(preview).toBeVisible();
  await expect(activity).toHaveAttribute('aria-expanded', 'true');
  if (isMobile) await activity.tap();
  else await activity.press('Space');
  await expect(preview).toBeHidden();

  await emit({ type: 'tool-result', toolName: 'read_polity_docs' });
  await expect(activity).toHaveCount(0);
  await expect(status).toHaveText(isMobile ? /denkt nach/ : /is thinking/);
  if (!isMobile) await expect(history).toBeFocused();
  await emit({ type: 'text-delta', text: 'The documentation has a help page.' });
  await emit(null);
  await expect(
    history.getByText('The documentation has a help page.', { exact: true })
  ).toBeVisible();
  await expect(status).toHaveText('');
});

test('sends an assistant prompt, retries a failed stream and renders the answer @nightly @mobile', async ({
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(240_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const prompt = 'Summarize the agenda for this test.';
  const answer = 'The test agenda covers a single election.';
  const reviewModel = { provider: 'openrouter', id: 'qa/reviewer', source: 'app' };
  const requests: { content?: string; originMessageId?: string; model?: typeof reviewModel }[] = [];

  await page.route('**/api/ai/catalog', route =>
    route.fulfill({
      json: {
        models: [
          {
            provider: 'openrouter',
            id: 'openrouter/free',
            label: 'Local QA model',
            source: 'app',
            free: true,
            supports_reasoning_effort: false,
            supports_tools: true,
            context_window: 8192,
          },
          {
            ...reviewModel,
            label: 'Local QA reviewer',
            free: true,
            supports_reasoning_effort: false,
            supports_tools: true,
            context_window: 4096,
          },
        ],
      },
    })
  );
  await page.route('**/api/ai/chat', async route => {
    const { content, model, originMessageId } = route
      .request()
      .postDataJSON() as (typeof requests)[number];
    requests.push({ content, model, originMessageId });
    if (requests.length === 1) {
      await route.fulfill({ status: 503, json: {} });
      return;
    }
    await route.fulfill({
      contentType: 'application/x-ndjson',
      body:
        [
          { type: 'text-delta', text: 'The test agenda ' },
          { type: 'text-delta', text: 'covers a single election.' },
        ]
          .map(event => JSON.stringify(event))
          .join('\n') + '\n',
    });
  });

  await page.goto('/messages?openAriaKai=true', { waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  const modelSelect = page
    .getByRole('combobox')
    .and(page.locator('[data-action-id="messages.assistant.model.select"]'));
  await expect(modelSelect).toContainText('Free Models Router', { timeout: 40_000 });
  if (isMobile) await modelSelect.tap();
  else await modelSelect.press('Enter');
  const reviewer = page.getByRole('option', { name: /Local QA reviewer/ });
  await expect(reviewer).toBeVisible();
  if (isMobile) await reviewer.tap();
  else {
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
  }
  await expect(modelSelect).toContainText('Local QA reviewer');
  await page.locator('[data-action-id="messages.assistant.prompt.change"]').fill(prompt);
  await page.locator('[data-action-id="messages.assistant.send"]').click({ timeout: 45_000 });
  const retry = page.locator('[data-action-id="messages.assistant.retry"]');
  await expect(retry).toBeVisible({ timeout: 45_000 });
  expect(requests).toEqual([
    { content: prompt, model: reviewModel, originMessageId: expect.any(String) },
  ]);

  await retry.click();
  await expect(page.getByText(answer, { exact: true })).toBeVisible({ timeout: 45_000 });
  await expect(retry).toBeHidden();
  expect(requests).toEqual([requests[0], requests[0]]);
  const [persisted] = await db()`
    select count(*)::int as count
    from public.message
    where sender_id = ${seed.userId}::uuid and content = ${prompt}
  `;
  expect(persisted?.count).toBe(1);
});

test('isolates pending assistant attachments when switching conversations @pr @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(180_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });

  const first = await seedMessageFlow(e2eRun.prefix, ARIA_KAI_USER_ID, seed.userId);
  const second = await seedMessageFlow(`${e2eRun.prefix}-second`, ARIA_KAI_USER_ID, seed.userId);
  const previousFile = 'previous-assistant-draft.txt';
  const currentFile = 'current-assistant-draft.txt';
  let releasePreviousUpload!: () => void;
  const previousUpload = new Promise<void>(resolve => {
    releasePreviousUpload = resolve;
  });
  const uploadPath = (file: string) => `**/storage/v1/object/uploads/editor-uploads/*-${file}`;

  await page.route('**/api/ai/catalog', route => route.fulfill({ json: { models: [] } }));
  for (const file of [previousFile, currentFile]) {
    await page.route(uploadPath(file), async route => {
      if (file === previousFile) await previousUpload;
      const path = new URL(route.request().url()).pathname.split('/object/')[1];
      await route.fulfill({
        status: 200,
        headers: { 'access-control-allow-origin': '*' },
        json: { Id: file, Key: path },
      });
    });
  }

  const action = (id: string) => page.locator(`[data-action-id="${id}"]`);
  const history = page.getByRole('region', { name: 'Message history' });
  const upload = action('messages.assistant.file.upload');
  const selectFile = async (name: string) => {
    const chooser = page.waitForEvent('filechooser');
    if (isMobile) await upload.tap();
    else await upload.press('Enter');
    await (
      await chooser
    ).setFiles({
      name,
      mimeType: 'text/plain',
      buffer: Buffer.from('Unsent test attachment'),
    });
  };

  try {
    await page.goto(`/messages?conversationId=${first.conversationId}`);
    await waitForAppReady(page);
    await expect(history.getByText(first.content, { exact: true })).toBeVisible();
    const pending = page.waitForRequest(uploadPath(previousFile));
    await selectFile(previousFile);
    await pending;
    await expect(upload).toBeDisabled();
    await expect(page.getByText(previousFile)).toBeVisible();

    if (isMobile) await action('messages.conversation.back').tap();
    await action('messages.conversation.search.change').fill(second.content);
    const result = action('messages.conversation.select');
    await expect(result).toHaveCount(1);
    if (isMobile) await result.tap();
    else await result.press('Enter');
    await expect(history.getByText(second.content, { exact: true })).toBeVisible();
    await expect(upload).toBeEnabled();
    await expect(page.getByText(previousFile)).toHaveCount(0);

    const previousResponse = page.waitForResponse(uploadPath(previousFile));
    releasePreviousUpload();
    expect(await (await previousResponse).finished()).toBeNull();
    await selectFile(currentFile);
    const removeAttachment = action('messages.assistant.attachment.remove');
    await expect(removeAttachment).toHaveCount(1);
    await expect(removeAttachment).toHaveAccessibleName(`Remove ${currentFile}`);
    await expect(page.getByText(previousFile)).toHaveCount(0);
    await expect(upload).toBeEnabled();
  } finally {
    releasePreviousUpload();
    await cleanupCommunicationFlow({ conversationId: first.conversationId });
    await cleanupCommunicationFlow({ conversationId: second.conversationId });
  }
});
