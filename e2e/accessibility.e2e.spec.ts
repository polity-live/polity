import AxeBuilder from '@axe-core/playwright';
import { expect, test as publicTest } from '@playwright/test';

import { db } from './fixtures/db';
import { createStudioProject } from './fixtures/studio';
import { test } from './fixtures/test';
import { waitForAppReady } from './fixtures/readiness';

async function expectNoSeriousAccessibilityViolations(page: import('@playwright/test').Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const blocking = results.violations
    .filter(violation => violation.impact === 'serious' || violation.impact === 'critical')
    .map(violation => ({
      id: violation.id,
      impact: violation.impact,
      nodes: violation.nodes.map(node => ({
        target: node.target.join(' '),
        html: node.html,
        failure: node.failureSummary,
      })),
    }));
  expect(blocking).toEqual([]);
}

publicTest.describe('public accessibility', () => {
  publicTest.use({
    contextOptions: { reducedMotion: 'reduce' },
    storageState: { cookies: [], origins: [] },
  });

  for (const [route, heading] of [
    ['/', undefined],
    ['/auth/sign-in', /Sign in to Polity|Bei Polity anmelden/],
    ['/docs', undefined],
  ] as const) {
    publicTest(
      `has no serious WCAG A/AA violations on ${route} @nightly @a11y`,
      async ({ page }) => {
        await page.goto(route);
        await expect(
          heading ? page.getByRole('heading', { name: heading }) : page.locator('h1')
        ).toBeVisible();
        await expectNoSeriousAccessibilityViolations(page);
      }
    );
  }

  publicTest(
    'supports keyboard focus order in the sign-in form @nightly @a11y',
    async ({ page }) => {
      await page.goto('/auth/sign-in');
      await expect(
        page.getByRole('heading', { name: /Sign in to Polity|Bei Polity anmelden/ })
      ).toBeVisible();

      const email = page.locator('#email');
      const password = page.locator('#password');
      const passwordVisibility = password.locator('..').getByRole('button');
      const submit = page
        .locator('form[data-action-id="auth.sign-in.submit.password"]')
        .locator('button[type="submit"]');

      await email.focus();
      await expect(email).toBeFocused();
      await page.keyboard.type('a11y-user@example.com');
      await password.focus();
      await expect(password).toBeFocused();
      await page.keyboard.type('AccessiblePassword!1');
      await page.keyboard.press('Tab');
      await expect(passwordVisibility).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(submit).toBeFocused();
      await expectNoSeriousAccessibilityViolations(page);
    }
  );
});

test('has no serious violations in the authenticated shell @nightly @a11y', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/home');
  await waitForAppReady(page);
  await expectNoSeriousAccessibilityViolations(page);
});

test('opens and closes the authenticated user menu by keyboard @nightly @a11y', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/home');
  await waitForAppReady(page);

  const trigger = page
    .locator('[data-action-id="navigation.user-menu.open"]')
    .and(page.getByRole('button', { name: /\S+/ }));
  await expect(trigger).toHaveCount(1);
  await expect(trigger).toHaveAccessibleName(/.+/);
  await trigger.focus();
  await expect(trigger).toBeFocused();
  await page.keyboard.press('Enter');

  const menu = page.getByRole('dialog', { name: 'Profile', exact: true });
  await expect(menu).toBeVisible();
  await expect(menu.locator(':focus')).toBeVisible();
  await expectNoSeriousAccessibilityViolations(page);

  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();

  await page.keyboard.press('ArrowDown');
  await expect(menu.getByRole('link', { name: 'Profile', exact: true })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(menu.getByRole('button', { name: 'Documentation & Feedback' })).toBeFocused();
  await page.keyboard.press('Enter');
  const docsDialog = page.getByRole('dialog', { name: 'Documentation & Feedback' });
  await expect(menu).toBeHidden();
  await expect(docsDialog.getByRole('button', { name: 'Close', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(docsDialog.getByRole('link', { name: 'Tutorial', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(docsDialog).toBeHidden();
  await expect(trigger).toBeFocused();

  await page.keyboard.press('Space');
  await expect(menu.getByRole('link', { name: 'Profile', exact: true })).toBeFocused();
  const signOut = menu.getByRole('button', { name: 'Sign out', exact: true });
  await expect(signOut).toBeVisible();
  await signOut.press('Enter');
  const logoutDialog = page.getByRole('alertdialog', { name: 'Sign out', exact: true });
  await expect(menu).toBeHidden();
  await expect(logoutDialog.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(logoutDialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test('keeps focus inside the invite-members dialog and restores its trigger @nightly @a11y', async ({
  page,
  seed,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`/group/${seed.groupId}/memberships`);
  await waitForAppReady(page);

  const trigger = page.locator('[data-action-id="groups.invitations.open.members-dialog"]');
  await expect(trigger).toHaveAccessibleName(/.+/);
  await trigger.focus();
  await page.keyboard.press('Enter');

  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAccessibleName(/.+/);
  await expect(dialog.locator(':focus')).toBeVisible();
  await expectNoSeriousAccessibilityViolations(page);

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test('supports focused keyboard input in a fixture-backed create form @nightly @a11y', async ({
  createFlowPage,
  e2eRun,
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await createFlowPage.goto('/create/group', 'one_page');
  await createFlowPage.expectLoaded('group');

  const name = createFlowPage.form.field('name').getByRole('textbox');
  await expect(name).toHaveAccessibleName(/.+/);
  await name.focus();
  await expect(name).toBeFocused();
  await page.keyboard.type(`${e2eRun.prefix} Accessible Group`);
  await expect(name).toHaveValue(`${e2eRun.prefix} Accessible Group`);
  await page.keyboard.press('Tab');
  await expect(name).not.toBeFocused();
  await expectNoSeriousAccessibilityViolations(page);
});

test('links Studio project filters to their project panels @nightly @a11y @mobile', async ({
  isMobile,
  page,
}) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/studio', { waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  const names = ['All', 'Mine', 'Shared with me'];
  const filters = page
    .getByRole('tablist')
    .filter({ has: page.getByRole('tab', { name: names[0], exact: true }) });
  const all = filters.getByRole('tab', { name: names[0], exact: true });
  await expect(all).toHaveAttribute('aria-selected', 'true');
  for (const [index, name] of names.entries()) {
    const tab = filters.getByRole('tab', { name, exact: true });
    if (index > 0) {
      if (isMobile) await tab.tap();
      else await page.keyboard.press('ArrowRight');
    } else if (!isMobile) {
      await all.focus();
    }
    await expect(tab).toHaveAttribute('aria-selected', 'true');
    const panel = page.getByRole('tabpanel', { name, exact: true });
    await expect(panel).toBeVisible();
    await expect(panel.getByRole('region', { name: 'Projects', exact: true })).toBeVisible();
    await expect(panel).toHaveAttribute('id', (await tab.getAttribute('aria-controls'))!);
    await expect(panel).toHaveAttribute('aria-labelledby', (await tab.getAttribute('id'))!);
  }
});

test('includes visible initials in the Studio presence control name and keeps them legible @nightly @a11y @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(150_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const sql = db();
  const title = `${e2eRun.prefix} Studio presence accessibility`;
  const [actor] = await sql<{ first_name: string; last_name: string }[]>`
    select first_name, last_name from public."user" where id = ${seed.userId}::uuid
  `;
  const initials = `${actor.first_name[0]}${actor.last_name[0]}`.toUpperCase();
  const name = `${actor.first_name} ${actor.last_name}`;
  try {
    const id = await createStudioProject(page, title);
    e2eRun.registerEntityId(id);
    const selector = '[data-action-id="editor.presence.collaborator.open"]';
    const collaborator = page.locator(selector);
    const visibleInitials = collaborator.getByText(initials, { exact: true });
    await visibleInitials.scrollIntoViewIfNeeded();
    await expect(visibleInitials).toBeInViewport();
    await expect(collaborator).toHaveAccessibleName(`${initials} ${name}`);
    const contrast = await new AxeBuilder({ page })
      .include(selector)
      .withRules(['color-contrast'])
      .analyze();
    expect(contrast.violations).toEqual([]);
    expect(contrast.passes.map(result => result.id)).toContain('color-contrast');
  } finally {
    await sql`delete from public.studio_project where owner_id = ${seed.userId}::uuid and title = ${title}`;
  }
});
