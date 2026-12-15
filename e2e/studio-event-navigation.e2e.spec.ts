import { db } from './fixtures/db';
import { waitForAppReady } from './fixtures/readiness';
import { test, expect } from './fixtures/test';

test.use({ serviceWorkers: 'block' });

test('keeps event and group navigation beside the Studio editor @mobile', async ({
  page,
  seed,
  e2eRun,
  isMobile,
}) => {
  const [project] = await db()`select id from studio_project where event_id = ${seed.eventId}`;
  expect(project?.id).toBeTruthy();
  e2eRun.registerEntityId(project.id);

  const eventPath = `/event/${seed.eventId}`;
  const studioPath = `${eventPath}/studio/${project.id}`;
  const contextNavigation = page.locator('[data-navigation-type="secondary"]:visible');
  const appNavigation = page.locator('[data-navigation-type="primary"]:visible');
  const editor = page.getByTestId('studio-editor');
  const top = editor.getByRole('toolbar', { name: 'Tools', exact: true });
  const bottom = editor.getByRole('toolbar', { name: 'Studio view and output' });

  await page.goto(eventPath, { waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  await contextNavigation.locator('[data-navigation-item-id="studio"]').click();
  await expect(page).toHaveURL(url => url.pathname === studioPath);
  await expect(contextNavigation.locator('[data-navigation-item-id="agenda"]')).toBeVisible();
  await expect(editor.getByTestId('studio-canvas')).toBeVisible({ timeout: 45_000 });
  await expect(bottom.getByRole('button')).toHaveCount(6);

  const [contextBounds, appBounds, topBounds, bottomBounds] = await Promise.all(
    [contextNavigation, appNavigation, top, bottom].map(locator => locator.boundingBox())
  );
  expect(contextBounds && appBounds && topBounds && bottomBounds).toBeTruthy();
  if (!contextBounds || !appBounds || !topBounds || !bottomBounds)
    throw new Error('Missing layout');
  if (isMobile) {
    expect(topBounds.y).toBeGreaterThanOrEqual(contextBounds.y + contextBounds.height - 1);
    expect(Math.abs(bottomBounds.y + bottomBounds.height - appBounds.y)).toBeLessThanOrEqual(1);
  } else {
    expect(bottomBounds.x + bottomBounds.width).toBeLessThanOrEqual(contextBounds.x + 1);
    expect(bottomBounds.y + bottomBounds.height).toBeCloseTo(page.viewportSize()!.height, 0);
  }

  const elements = bottom.getByRole('button', { name: 'Elements', exact: true });
  await elements.click();
  const panel = page.getByRole('dialog', { name: 'Elements', exact: true });
  await expect(panel).toBeVisible();
  if (isMobile) await expect(panel).toHaveClass(/bottom-0/);
  else await expect(panel).toHaveAttribute('data-side', 'top');
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(elements).toBeFocused();

  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(editor.getByTestId('studio-canvas')).toBeVisible({ timeout: 45_000 });
  await editor.getByRole('link', { name: 'Back to Event', exact: true }).click();
  await expect(page).toHaveURL(url => url.pathname === eventPath);

  await page.goto(`/group/${seed.groupId}/studio/${project.id}`, {
    waitUntil: 'domcontentloaded',
  });
  await expect(editor.getByTestId('studio-canvas')).toBeVisible({ timeout: 45_000 });
  await expect(bottom).toBeVisible();
  await expect(contextNavigation.locator('[data-navigation-item-id="events"]')).toBeVisible();
  await expect(contextNavigation.locator('[data-navigation-item-id="agenda"]')).toHaveCount(0);
});
