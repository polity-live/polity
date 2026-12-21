import { expect, test } from './fixtures/test';
import { db } from './fixtures/db';
import { waitForAppReady } from './fixtures/readiness';
import { seedActiveMembership } from './fixtures/domains/groups';

test('persists profile edits across desktop and mobile reloads @pr @mobile @agent1-promotion', async ({
  page,
  e2eUser,
}) => {
  const sql = db();
  const [original] = await sql<{ first_name: string | null }[]>`
    select first_name from public."user" where id = ${e2eUser.id}::uuid
  `;
  const editedName = `Flow-${e2eUser.id.slice(0, 8)}`;

  try {
    await page.goto(`/user/${e2eUser.id}/settings?tab=basic-info`);
    await waitForAppReady(page);
    await page.locator('#firstName').fill(editedName);
    await page
      .locator('form[data-action-id="users.profile.save"]')
      .getByRole('button', { name: /save profile/i })
      .click();
    await expect
      .poll(async () => {
        const [row] = await sql<{ first_name: string | null }[]>`
          select first_name from public."user" where id = ${e2eUser.id}::uuid
        `;
        return row?.first_name;
      })
      .toBe(editedName);

    await expect(page).toHaveURL(url => url.pathname === `/user/${e2eUser.id}`);
    await page.goto(`/user/${e2eUser.id}/settings?tab=basic-info`);
    await page.reload();
    await waitForAppReady(page);
    await expect(page.locator('#firstName')).toHaveValue(editedName);
  } finally {
    await sql`
      update public."user" set first_name = ${original?.first_name ?? null}
      where id = ${e2eUser.id}::uuid
    `;
  }
});

test('keeps user menu shortcuts usable as navigation data loads @nightly @a11y @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(155_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  await seedActiveMembership(e2eRun.prefix, seed.groupId, seed.userId);

  const amendmentQuery = 'amendments.currentUserOpenNavigationAmendments';
  const delayedSubscriptions: (() => void)[] = [];
  let holdAmendments = true;
  await page.routeWebSocket(/\/sync\/v\d+\/connect(?:\?|$)/, socket => {
    const server = socket.connectToServer();
    socket.onMessage(message => {
      if (!holdAmendments || typeof message !== 'string' || !message.includes(amendmentQuery)) {
        server.send(message);
        return;
      }

      const [type, body] = JSON.parse(message) as [
        string,
        { desiredQueriesPatch?: { op: string; name?: string }[] },
      ];
      if (type !== 'changeDesiredQueries' || !body.desiredQueriesPatch) {
        server.send(message);
        return;
      }

      const patches = body.desiredQueriesPatch;
      const isAmendmentSubscription = (patch: (typeof patches)[number]) =>
        patch.op === 'put' && patch.name === amendmentQuery;
      const delayed = patches.filter(isAmendmentSubscription);
      if (delayed.length === 0) {
        server.send(message);
        return;
      }
      delayedSubscriptions.push(() =>
        server.send(JSON.stringify([type, { ...body, desiredQueriesPatch: delayed }]))
      );
      const ready = patches.filter(patch => !isAmendmentSubscription(patch));
      if (ready.length > 0) {
        server.send(JSON.stringify([type, { ...body, desiredQueriesPatch: ready }]));
      }
    });
  });

  await page.goto(`/user/${seed.userId}/settings?tab=basic-info`);
  await waitForAppReady(page);
  const trigger = page.getByRole('button').and(page.locator('[data-user-menu-trigger]:visible'));
  await expect(trigger).toHaveAccessibleName(/\bProfile$/);
  if (isMobile) await trigger.tap();
  else await trigger.press('Enter');

  const menu = page.getByRole('menu');
  const loading = menu.getByTestId('user-menu-navigation-loading');
  const profile = menu.getByRole('menuitem', { name: 'Profile', exact: true });
  const settings = menu.getByRole('menuitem', { name: 'Settings', exact: true });
  const groups = menu.locator('[data-action-id="navigation.user-menu.groups.toggle"]');
  const group = menu.locator(`a[href="/group/${seed.groupId}"]`);
  const events = menu.locator('[data-action-id="navigation.user-menu.events.toggle"]');
  const event = menu.locator(`a[href="/event/${seed.eventId}"]`);
  const amendments = menu.locator('[data-action-id="navigation.user-menu.amendments.toggle"]');
  await expect.poll(() => delayedSubscriptions.length).toBeGreaterThan(0);
  await expect(loading).toBeVisible();
  await expect(profile).toHaveAttribute('href', `/user/${seed.userId}`);
  await expect(settings).toHaveAttribute('href', `/user/${seed.userId}/settings`);
  await expect(group).toBeVisible({ timeout: 25_000 });
  await expect(events).toBeVisible({ timeout: 25_000 });
  await expect(loading).toBeVisible();
  await expect(amendments).toHaveCount(0);

  const docs = menu.getByRole('menuitem', { name: 'Documentation & Feedback', exact: true });
  if (!isMobile) {
    await expect(profile).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(docs).toBeFocused();
  }

  holdAmendments = false;
  for (const release of delayedSubscriptions) release();
  await expect(loading).toHaveCount(0, { timeout: 25_000 });
  await expect(amendments).toBeVisible();

  if (isMobile) {
    await groups.tap();
    await expect(group).toBeHidden();
    await groups.tap();
    await expect(group).toBeVisible();
    await events.tap();
    await expect(event).toBeVisible();
    await amendments.tap();
  } else {
    await expect(docs).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(groups).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(group).toBeHidden();
    await expect(groups).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(group).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await expect(group).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(events).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(event).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await expect(event).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(amendments).toBeFocused();
    await page.keyboard.press('Enter');
  }
  const amendment = menu.locator(`a[href="/amendment/${seed.amendmentId}"]`);
  await expect(amendment).toBeVisible();
  if (isMobile) await amendment.tap();
  else {
    await page.keyboard.press('ArrowDown');
    await expect(amendment).toBeFocused();
    await page.keyboard.press('Enter');
  }
  await expect(page).toHaveURL(url => url.pathname.startsWith(`/amendment/${seed.amendmentId}`));
  await expect(menu).toBeHidden();
});
