import { expect, test } from './fixtures/test';
import { installCommunicationBoundaryFakes } from './fixtures/domains/communications';
import { db } from './fixtures/db';
import { waitForAppReady } from './fixtures/readiness';

test.use({ serviceWorkers: 'block' });

test('receives tool events from the local AI stream fixture @nightly', async ({ page }) => {
  const ledger = await installCommunicationBoundaryFakes(page);
  await page.goto('/messages?openAriaKai=true');
  const events = await page.evaluate(async () => {
    const response = await fetch('/api/ai/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'Archive the dataset' }] }),
    });
    return (await response.text())
      .trim()
      .split('\n')
      .map(line => JSON.parse(line) as { type: string; toolName?: string; text?: string });
  });
  expect(events).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ type: 'text-delta', text: 'The dataset can be archived.' }),
      expect.objectContaining({ type: 'tool-call', toolName: 'archiveDataset' }),
      expect.objectContaining({ type: 'tool-result', toolName: 'archiveDataset' }),
    ])
  );
  expect(ledger.aiRequests).toBe(1);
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
