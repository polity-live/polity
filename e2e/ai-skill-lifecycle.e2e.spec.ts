import type { Locator, Page } from '@playwright/test';
import { DEFAULT_AI_SKILLS } from '../src/features/assistant/logic/defaultAiSkills';
import { db } from './fixtures/db';
import { waitForAppReady } from './fixtures/readiness';
import { deterministicE2EUuid } from './fixtures/run';
import { expect, test } from './fixtures/test';

test.use({ serviceWorkers: 'block' });

async function openReady(page: Page, path: string) {
  await page.goto(path, { waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
}

test('creates, edits, uses, disables and deletes a custom skill @nightly @mobile', async ({
  e2eUser,
  isMobile,
  page,
}) => {
  test.setTimeout(300_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const activate = (item: Locator) => (isMobile ? item.tap() : item.press('Enter'));
  const suffix = e2eUser.id.slice(0, 8);
  const skillName = `Meeting review ${suffix}`;
  const updatedName = `Updated ${skillName}`;
  const slug = `qa-review-${suffix}`;
  const alias = `qa-agenda-${suffix}`;
  const instructions = 'Return a short list of action items from the meeting.';
  const updatedInstructions = 'Return the decisions and their owners.';
  const skillSettings = `/user/${e2eUser.id}/settings?tab=ai`;
  const chat = '/messages?openAriaKai=true';
  const requests: { content?: string; skillSlugs?: string[] }[] = [];

  await page.route('**/api/ai/catalog', route =>
    route.fulfill({
      json: {
        credentials: [],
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
  await page.route('**/api/ai/chat', route => {
    const { content, skillSlugs } = route.request().postDataJSON() as (typeof requests)[number];
    requests.push({ content, skillSlugs });
    return route.fulfill({
      contentType: 'application/x-ndjson',
      body: JSON.stringify({ type: 'text-delta', text: 'The meeting actions are ready.' }) + '\n',
    });
  });

  const storedSkill = async () => {
    const [skill] =
      await db()`select name, slug, aliases, system_prompt, enabled from public.ai_skill
      where user_id=${e2eUser.id} and slug=${slug}`;
    return skill ?? null;
  };
  await openReady(page, skillSettings);
  const create = page.locator('[data-action-id="users.ai.custom-skill.create"]');
  await expect(create).toBeVisible({ timeout: 35_000 });
  await activate(create);
  const editor = page.getByRole('dialog');
  const save = editor.locator('[data-action-id="users.ai.skill-dialog.save"]');
  const nameInput = editor.getByRole('textbox', { name: 'Name', exact: true });
  const slugInput = editor.getByRole('textbox', { name: 'Slug', exact: true });
  const promptInput = editor.getByRole('textbox', { name: 'System prompt', exact: true });
  await expect(save).toBeDisabled();
  await nameInput.fill(skillName);
  await promptInput.fill(instructions);
  await slugInput.fill('not a valid slug');
  await expect(slugInput).toHaveAttribute('aria-invalid', 'true');
  await expect(slugInput).toHaveAccessibleDescription(
    'Skill slug may only contain letters, numbers, and hyphens'
  );
  await expect(save).toBeDisabled();
  await slugInput.fill(slug);
  const aliasInput = editor.getByRole('textbox', { name: 'Aliases', exact: true });
  await aliasInput.fill(alias);
  await aliasInput.press('Enter');
  await expect(save).toBeEnabled();
  await activate(save);
  await expect(editor).toBeHidden({ timeout: 35_000 });
  await expect.poll(storedSkill, { timeout: 35_000 }).toEqual({
    name: skillName,
    slug,
    aliases: alias,
    system_prompt: instructions,
    enabled: true,
  });

  await openReady(page, skillSettings);
  const row = page.getByRole('row').filter({ hasText: `/${slug}` });
  const edit = row.locator('[data-action-id="users.ai.custom-skill.edit"]');
  const toggle = row.locator('[data-action-id="users.ai.custom-skill.toggle"]');
  await expect(edit).toBeVisible({ timeout: 35_000 });
  await activate(edit);
  await expect(nameInput).toHaveValue(skillName);
  await expect(promptInput).toHaveValue(instructions);
  await nameInput.fill(updatedName);
  await promptInput.fill(updatedInstructions);
  await activate(save);
  await expect(editor).toBeHidden({ timeout: 35_000 });
  await expect.poll(storedSkill, { timeout: 35_000 }).toMatchObject({
    name: updatedName,
    system_prompt: updatedInstructions,
  });
  await expect.soft(toggle).toHaveAccessibleName(`Toggle ${updatedName}`, { timeout: 3000 });

  await openReady(page, chat);
  const chatPrompt = page.locator('[data-action-id="messages.assistant.prompt.change"]');
  const suggestion = page
    .locator('[data-action-id="messages.assistant.suggestion.skill.select"]')
    .filter({ hasText: updatedName });
  await expect(chatPrompt).toBeEditable({ timeout: 35_000 });
  await chatPrompt.fill(`/${alias}`);
  await expect(suggestion).toBeVisible({ timeout: 35_000 });
  if (isMobile) await suggestion.tap();
  else await chatPrompt.press('Enter');
  const chip = page.locator('[data-action-id="messages.assistant.skill.remove"]');
  await expect(chip).toBeVisible();
  await chatPrompt.fill('Summarize the test meeting.');
  await activate(page.locator('[data-action-id="messages.assistant.send"]'));
  await expect(page.getByText('The meeting actions are ready.', { exact: true })).toBeVisible({
    timeout: 35_000,
  });
  expect(requests).toEqual([{ content: 'Summarize the test meeting.', skillSlugs: [slug] }]);

  await openReady(page, skillSettings);
  await expect(toggle).toBeChecked({ timeout: 35_000 });
  if (isMobile) {
    await toggle.evaluate(element => element.scrollIntoView({ block: 'center', inline: 'center' }));
  }
  await activate(toggle);
  await expect.poll(storedSkill, { timeout: 35_000 }).toMatchObject({ enabled: false });
  await openReady(page, chat);
  await expect(chatPrompt).toBeEditable({ timeout: 35_000 });
  await chatPrompt.fill(`/${alias}`);
  await expect(suggestion).toHaveCount(0);

  await openReady(page, skillSettings);
  await expect(toggle).not.toBeChecked({ timeout: 35_000 });
  const remove = row.locator('[data-action-id="users.ai.custom-skill.delete"]');
  await activate(remove);
  const confirm = page.getByRole('alertdialog');
  await expect(confirm).toContainText(updatedName);
  await activate(confirm.getByRole('button', { name: 'Cancel', exact: true }));
  await expect(row).toBeVisible();
  await activate(remove);
  await activate(confirm.getByRole('button', { name: 'Delete', exact: true }));
  await expect.poll(storedSkill, { timeout: 35_000 }).toBeNull();
  await openReady(page, skillSettings);
  await expect(create).toBeVisible({ timeout: 35_000 });
  await expect(row).toHaveCount(0);
});

test('preserves a custom skill when its slug is changed to a built-in slug @nightly @mobile', async ({
  e2eRun,
  e2eUser,
  isMobile,
  page,
}) => {
  test.setTimeout(155_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const activate = (item: Locator) => (isMobile ? item.tap() : item.press('Enter'));
  await page.route('**/api/ai/catalog', route =>
    route.fulfill({ json: { credentials: [], models: [] } })
  );
  const id = deterministicE2EUuid(`${e2eRun.prefix}:skill-slug-edit`);
  const originalSlug = `qa-slug-${e2eUser.id.slice(0, 8)}`;
  const builtInSlug = DEFAULT_AI_SKILLS[0].slug;
  const skillSettings = `/user/${e2eUser.id}/settings?tab=ai`;
  const sql = db();
  await sql`insert into public.ai_skill (id,user_id,slug,name,system_prompt,enabled,created_at,updated_at)
    values (${id},${e2eUser.id},${originalSlug},'Reserved slug check','List the meeting agenda.',true,now(),now())`;
  await openReady(page, skillSettings);
  const row = page.getByRole('row').filter({ hasText: `/${originalSlug}` });
  const edit = row.locator('[data-action-id="users.ai.custom-skill.edit"]');
  await expect(edit).toBeVisible({ timeout: 35_000 });
  await activate(edit);
  const editor = page.getByRole('dialog');
  const slug = editor.getByRole('textbox', { name: 'Slug', exact: true });
  await slug.fill(builtInSlug);
  await expect.soft(slug).toHaveAttribute('aria-invalid', 'true', { timeout: 2500 });
  const save = editor.locator('[data-action-id="users.ai.skill-dialog.save"]');
  if (await save.isEnabled()) await activate(save);
  await expect(editor).toBeVisible();
  const [stored] = await sql`select slug from public.ai_skill where id=${id}`;
  expect(stored?.slug).toBe(originalSlug);
  await expect(save).toBeDisabled();
});
