import type { TestInfo } from '@playwright/test';
import { test, expect } from './fixtures/test';
import { getAppTutorialExpectedInputs } from '../src/features/app-tutorial/catalog';
import { db } from './fixtures/db';
import { waitForAppReady } from './fixtures/readiness';
import {
  cleanupTutorialRuns,
  restoreTutorialCompletion,
  tutorialCompletionFor,
  tutorialRunIdFor,
  tutorialSandboxRowCount,
} from './fixtures/tutorial-flow-page';

const FULL_TUTORIAL_SCENARIOS = [
  {
    name: 'mobile in de',
    tags: '@nightly @mobile',
    language: 'de',
    viewport: { width: 393, height: 852 },
  },
  {
    name: 'desktop in en',
    tags: '@nightly',
    language: 'en',
    viewport: { width: 1280, height: 720 },
  },
] as const;

async function attachTutorialSuggestions(testInfo: TestInfo, runId: string) {
  const suggestions = await db()`
    select request.title, request.change_type, request.new_text, request.status
    from public.app_tutorial_entity entity
    join public.change_request request on request.amendment_id = entity.entity_id
    where entity.run_id = ${runId} and entity.alias = 'amendmentId'
    order by request.created_at
  `;
  await testInfo.attach('tutorial-saved-suggestions', {
    body: JSON.stringify(suggestions),
    contentType: 'application/json',
  });
}

test.describe.serial('localized live tutorial', () => {
  for (const scenario of FULL_TUTORIAL_SCENARIOS) {
    test(`completes all live tutorial checkpoints on ${scenario.name} ${scenario.tags}`, async ({
      page,
      e2eUser,
      tutorialFlowPage,
    }, testInfo) => {
      test.setTimeout(15 * 60_000);

      await page.setViewportSize(scenario.viewport);
      expect(page.viewportSize()).toEqual(scenario.viewport);

      const originalCompletion = await tutorialCompletionFor(e2eUser.id);
      let createdRunId: string | null = null;

      try {
        await cleanupTutorialRuns(e2eUser.id);
        await tutorialFlowPage.installExternalServiceStubs();
        await tutorialFlowPage.useLanguage(e2eUser.id, scenario.language);
        await page.goto('/onboarding?restart=true');
        await page.waitForURL(/\/home$/, { timeout: 120_000 });
        await tutorialFlowPage.waitForTutorialRestartRequests();
        expect(tutorialFlowPage.tutorialRestartRequestCount()).toBe(1);
        await page.reload({ waitUntil: 'domcontentloaded' });
        tutorialFlowPage.resetBrowserErrors();
        await waitForAppReady(page);
        await expect(page.locator('html')).toHaveAttribute('lang', scenario.language, {
          timeout: 30_000,
        });

        await expect.poll(() => tutorialRunIdFor(e2eUser.id), { timeout: 120_000 }).not.toBeNull();
        createdRunId = await tutorialRunIdFor(e2eUser.id);
        if (!createdRunId) throw new Error('Tutorial run was not created.');

        await tutorialFlowPage.completeAllCheckpoints();

        await expect(page).toHaveURL(/\/home$/);
        await expect(page.locator('[data-tutorial-checkpoint]')).toHaveCount(0);
        await expect.poll(() => tutorialCompletionFor(e2eUser.id)).not.toBeNull();
        await expect.poll(() => tutorialRunIdFor(e2eUser.id)).toBeNull();
        const runId = createdRunId;
        await expect.poll(() => tutorialSandboxRowCount(runId)).toBe(0);
      } catch (error) {
        if (createdRunId)
          await attachTutorialSuggestions(testInfo, createdRunId).catch(() => undefined);
        throw error;
      } finally {
        await cleanupTutorialRuns(e2eUser.id);
        await restoreTutorialCompletion(e2eUser.id, originalCompletion);
      }
    });
  }
});

test('saves the German tutorial suggestion and advances the coach on mobile @nightly @mobile', async ({
  page,
  e2eUser,
  tutorialFlowPage,
}, testInfo) => {
  test.setTimeout(300_000);

  const sql = db();
  const originalCompletion = await tutorialCompletionFor(e2eUser.id);
  let runId: string | null = null;

  try {
    await cleanupTutorialRuns(e2eUser.id);
    await tutorialFlowPage.useLanguage(e2eUser.id, 'de');
    await page.goto('/onboarding?restart=true');
    await page.waitForURL(/\/home$/, { timeout: 120_000 });
    await tutorialFlowPage.waitForTutorialRestartRequests();
    runId = await tutorialRunIdFor(e2eUser.id);
    if (!runId) throw new Error('Tutorial run was not created');

    const [amendment] = await sql<{ id: string }[]>`
      select entity_id as id from public.app_tutorial_entity where run_id = ${runId} and alias = 'amendmentId'
    `;
    const amendmentId = amendment.id;
    await sql`
      update public.app_tutorial_run
      set current_checkpoint_id = 'switch-suggest-internal'
      where id = ${runId} and user_id = ${e2eUser.id}
    `;

    await page.goto(`/amendment/${amendmentId}/text`);
    await waitForAppReady(page);
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');
    await tutorialFlowPage.completeCheckpoint('switch-suggest-internal');
    await tutorialFlowPage.completeCheckpoint('create-change-request');

    const expectedText = getAppTutorialExpectedInputs('de').changeRequestText;
    const suggestions = await sql`
      select new_text, status from public.change_request
      where amendment_id = ${amendmentId} and position(${expectedText} in new_text) > 0
    `;
    expect(suggestions).toMatchObject([
      { new_text: expect.stringContaining(expectedText), status: 'open' },
    ]);
  } catch (error) {
    if (runId) await attachTutorialSuggestions(testInfo, runId).catch(() => undefined);
    throw error;
  } finally {
    await cleanupTutorialRuns(e2eUser.id);
    await restoreTutorialCompletion(e2eUser.id, originalCompletion);
  }
});
