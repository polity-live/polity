import type { Locator } from '@playwright/test';
import { waitForAppReady } from './fixtures/readiness';
import { expect, test } from './fixtures/test';

test.use({ serviceWorkers: 'block' });

test('saves, replaces and removes a provider key without overlapping credential actions @nightly @mobile', async ({
  e2eUser,
  isMobile,
  page,
}) => {
  test.setTimeout(155_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const activate = (item: Locator) => (isMobile ? item.tap() : item.press('Enter'));
  const settings = `/user/${e2eUser.id}/settings?tab=ai`;
  const initialKey = 'qa-inert-placeholder-first';
  const replacementKey = 'qa-inert-placeholder-second';
  const updates: { provider: string; apiKey: string }[] = [];
  const removals: { provider: string }[] = [];
  let markReplacementStarted!: () => void;
  const replacementStarted = new Promise<void>(resolve => {
    markReplacementStarted = resolve;
  });
  let releaseReplacement!: () => void;
  const replacementReleased = new Promise<void>(resolve => {
    releaseReplacement = resolve;
  });
  let hint: string | null = null;
  const catalog = () => ({
    credentials: hint
      ? [{ provider: 'openai', has_key: true, key_hint: hint, updated_at: '2026-01-01T12:00:00Z' }]
      : [],
    models: [],
  });
  await page.route('**/api/ai/catalog', route => route.fulfill({ json: catalog() }));
  await page.route('**/api/ai/credentials', async route => {
    const request = route.request();
    if (request.method() === 'POST') {
      const payload = request.postDataJSON() as (typeof updates)[number];
      updates.push(payload);
      if (updates.length === 1) return route.fulfill({ status: 503, body: 'Local QA outage' });
      if (updates.length === 3) {
        markReplacementStarted();
        await replacementReleased;
      }
      hint = `••••${payload.apiKey.slice(-5)}`;
      return route.fulfill({ json: catalog() });
    }

    expect(request.method()).toBe('DELETE');
    removals.push(request.postDataJSON() as (typeof removals)[number]);
    hint = null;
    return route.fulfill({ json: catalog() });
  });

  await page.goto(settings, { waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  const providers = page.locator('[data-tutorial-anchor="settings-byoc"]');
  const openAi = providers
    .locator('[data-slot="card"]')
    .filter({ has: page.locator('#ai-provider-openai') });
  const key = openAi.locator('#ai-provider-openai');
  const save = openAi.locator('[data-action-id="users.ai.credential.save"]');
  const remove = openAi.locator('[data-action-id="users.ai.credential.delete"]');
  const feedback = page.locator('[data-sonner-toast]');
  await expect(openAi.getByText('No key saved', { exact: true })).toBeVisible({ timeout: 35_000 });
  await expect(remove).toBeDisabled();
  await key.fill(`  ${initialKey}  `);
  await expect(key).toHaveAttribute('type', 'password');
  await activate(save);
  await expect(feedback.getByText('Failed to save API key', { exact: true })).toBeVisible();
  await expect(key).toHaveValue(`  ${initialKey}  `);
  await activate(save);
  await expect(openAi.getByText('Saved on server', { exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await expect(key).toHaveValue('');
  await expect(openAi.getByText('••••first', { exact: true })).toBeVisible();

  await key.fill(replacementKey);
  await activate(save);
  try {
    await replacementStarted;
    await expect.soft(remove).toBeDisabled({ timeout: 2500 });
    await expect.soft(key).toBeDisabled({ timeout: 2500 });
  } finally {
    releaseReplacement();
  }
  await expect(key).toHaveValue('');
  await expect(openAi.getByText('••••econd', { exact: true })).toBeVisible();
  expect(updates).toEqual([
    { provider: 'openai', apiKey: initialKey },
    { provider: 'openai', apiKey: initialKey },
    { provider: 'openai', apiKey: replacementKey },
  ]);
  expect(removals).toEqual([]);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(openAi.getByText('••••econd', { exact: true })).toBeVisible({ timeout: 35_000 });
  await expect(key).toHaveValue('');
  await activate(remove);
  await expect(openAi.getByText('No key saved', { exact: true })).toBeVisible();
  await expect(remove).toBeDisabled();
  expect(removals).toEqual([{ provider: 'openai' }]);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(openAi.getByText('No key saved', { exact: true })).toBeVisible({ timeout: 35_000 });
  await expect(key).toHaveValue('');
});
