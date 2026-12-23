import { expect, test } from './fixtures/test';
import {
  cleanupCommunicationFlow,
  installCommunicationBoundaryFakes,
  seedNotificationFlow,
} from './fixtures/domains/communications';
import { db } from './fixtures/db';
import { waitForAppReady } from './fixtures/readiness';

test('opens a persisted notification deep link and saves its read state @pr', async ({
  e2eRun,
  page,
  seed,
}) => {
  await installCommunicationBoundaryFakes(page);
  const fixture = await seedNotificationFlow(e2eRun.prefix, seed.userId, `/group/${seed.groupId}`);
  try {
    await page.goto('/notifications');
    await page.getByRole('link', { name: fixture.title }).click();
    await expect(page).toHaveURL(new RegExp(`/group/${seed.groupId}(?:[/?#]|$)`));
    await expect(page.getByText(seed.groupName, { exact: true })).toBeVisible();
    await expect
      .poll(async () => {
        const rows = await db()`
          select coalesce(is_read, false) as is_read
          from public.notification
          where id = ${fixture.notificationId}::uuid
        `;
        return rows[0]?.is_read;
      })
      .toBe(true);
  } finally {
    await cleanupCommunicationFlow({ notificationId: fixture.notificationId });
  }
});

test('preserves notification read and trash state across reloads @pr @mobile', async ({
  e2eRun,
  page,
  seed,
}) => {
  test.setTimeout(180_000);

  await installCommunicationBoundaryFakes(page);
  const fixture = await seedNotificationFlow(e2eRun.prefix, seed.userId, `/group/${seed.groupId}`);
  const card = page.locator('[data-slot="notification-list-item"]').filter({
    has: page.getByText(fixture.title, { exact: true }),
  });
  const tab = (name: 'read' | 'unread' | 'trash') =>
    page.locator(`[data-action-id="notifications.tabs.select.${name}"]`);
  const readState = async () => {
    const [state] = await db()`
      select read_at is not null as read, dismissed_at is not null as dismissed
      from public.notification_user_state
      where notification_id = ${fixture.notificationId}::uuid and user_id = ${seed.userId}::uuid
    `;
    return state;
  };

  try {
    await page.goto('/notifications', { waitUntil: 'domcontentloaded' });
    await waitForAppReady(page);
    await tab('unread').click();
    await expect(card).toBeVisible({ timeout: 45_000 });
    await card.locator('[data-action-id="notifications.item.toggle.read-state"]').click();
    await expect
      .poll(readState, { timeout: 30_000 })
      .toMatchObject({ read: true, dismissed: false });
    await expect(card).toHaveCount(0);

    await tab('read').click();
    await expect(card).toBeVisible();
    await card.locator('[data-action-id="notifications.item.hide.for-me"]').click();
    await expect
      .poll(readState, { timeout: 30_000 })
      .toMatchObject({ read: true, dismissed: true });
    await expect(card).toHaveCount(0);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(page);
    await tab('trash').click();
    await expect(card).toBeVisible();
    await card.locator('[data-action-id="notifications.item.restore.from-trash"]').click();
    await expect
      .poll(readState, { timeout: 30_000 })
      .toMatchObject({ read: true, dismissed: false });
    await expect(card).toHaveCount(0);

    await tab('read').click();
    await expect(card).toBeVisible({ timeout: 30_000 });
    await card.locator('[data-action-id="notifications.item.toggle.read-state"]').click();
    await expect
      .poll(readState, { timeout: 30_000 })
      .toMatchObject({ read: false, dismissed: false });
    await expect(card).toHaveCount(0, { timeout: 30_000 });
    await tab('unread').click();
    await expect(card).toBeVisible({ timeout: 30_000 });
  } finally {
    await cleanupCommunicationFlow({ notificationId: fixture.notificationId });
  }
});
