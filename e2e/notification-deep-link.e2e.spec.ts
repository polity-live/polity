import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures/test';
import {
  cleanupCommunicationFlow,
  installCommunicationBoundaryFakes,
  seedNotificationFlow,
} from './fixtures/domains/communications';
import { db } from './fixtures/db';
import { waitForAppReady } from './fixtures/readiness';
import { deterministicE2EUuid } from './fixtures/run';

async function seedGroupActivity(
  prefix: string,
  groupId: string,
  title: string,
  date = new Date()
) {
  const id = deterministicE2EUuid(`${prefix}:${title}`);
  await db()`insert into public.notification (
    id, recipient_entity_type, recipient_entity_id, recipient_group_id,
    title, message, type, category, is_read, created_at, updated_at
  ) values (
    ${id}::uuid, 'group', ${groupId}::uuid, ${groupId}::uuid,
    ${title}, 'Group activity', 'system_notification', 'entity_activity', false, ${date}, now()
  )`;
  return id;
}

function notificationCard(page: Page, title: string) {
  return page.locator('[data-slot="notification-list-item"]').filter({
    has: page.getByText(title, { exact: true }),
  });
}

test('keeps inbox and group activity read states separate during bulk actions @nightly @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(180_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const activate = (item: Locator) => (isMobile ? item.tap() : item.click());
  const groupPath = `/group/${seed.groupId}/notifications`;
  const sql = db();
  const firstTitle = 'Workshop schedule';
  const secondTitle = 'Editorial update';
  const activity = await seedGroupActivity(e2eRun.prefix, seed.groupId, firstTitle);
  const second = await seedGroupActivity(e2eRun.prefix, seed.groupId, secondTitle);
  const otherGroup = await seedGroupActivity(
    e2eRun.prefix,
    seed.linkedGroupId,
    'Linked group update'
  );
  const personal = await seedNotificationFlow(e2eRun.prefix, seed.userId, '/notifications');
  const readStates = async () => {
    const records = await sql`select notification.id, state.read_at is not null as read
      from public.notification notification
      left join public.notification_user_state state on state.notification_id=notification.id
        and state.user_id=${seed.userId}::uuid
      where notification.id in (${activity}, ${second}, ${otherGroup}, ${personal.notificationId})`;
    return Object.fromEntries(records.map(row => [row.id, row.read]));
  };
  const expectedReadStates = (personalRead: boolean, groupRead: boolean) => ({
    [personal.notificationId]: personalRead,
    [activity]: groupRead,
    [second]: groupRead,
    [otherGroup]: false,
  });

  try {
    await page.goto('/notifications', { waitUntil: 'domcontentloaded' });
    await waitForAppReady(page);
    await expect(notificationCard(page, personal.title)).toBeVisible({ timeout: 35_000 });
    await expect(notificationCard(page, firstTitle)).toHaveCount(0);
    await activate(page.locator('[data-action-id="notifications.header.mark-all.read"]'));
    await expect.poll(readStates, { timeout: 25_000 }).toEqual(expectedReadStates(true, false));

    await page.goto(groupPath, { waitUntil: 'domcontentloaded' });
    await waitForAppReady(page);
    await activate(page.locator('[data-action-id="notifications.entity-tabs.select.unread"]'));
    await expect(notificationCard(page, firstTitle)).toBeVisible({ timeout: 35_000 });
    await expect(notificationCard(page, secondTitle)).toBeVisible();
    const search = page.getByPlaceholder('Search notifications...');
    const clearSearch = page.getByRole('button', { name: 'Clear search', exact: true });
    await search.fill('Editorial');
    await expect(notificationCard(page, firstTitle)).toHaveCount(0);
    await expect(notificationCard(page, secondTitle)).toBeVisible();
    if (isMobile) {
      await clearSearch.tap();
    } else {
      await page.keyboard.press('Tab');
      await expect(clearSearch).toBeFocused();
      await page.keyboard.press('Enter');
    }
    await expect(search).toHaveValue('');
    await expect(search).toBeFocused();
    await expect(notificationCard(page, firstTitle)).toBeVisible();
    await page.keyboard.type('Workshop');
    await expect(notificationCard(page, secondTitle)).toHaveCount(0);
    await expect(notificationCard(page, firstTitle)).toBeVisible();
    await activate(page.locator('[data-action-id="notifications.entity.mark-all.read"]'));
    await expect.poll(readStates, { timeout: 25_000 }).toEqual(expectedReadStates(true, true));

    await page.goto('/notifications', { waitUntil: 'domcontentloaded' });
    await waitForAppReady(page);
    await activate(page.locator('[data-action-id="notifications.header.menu.open"]'));
    await activate(page.locator('[data-action-id="notifications.header.mark-all.unread"]'));
    await expect.poll(readStates, { timeout: 25_000 }).toEqual(expectedReadStates(false, true));

    await page.goto(groupPath, { waitUntil: 'domcontentloaded' });
    await waitForAppReady(page);
    await activate(page.locator('[data-action-id="notifications.entity-tabs.select.read"]'));
    await expect(notificationCard(page, firstTitle)).toBeVisible({ timeout: 35_000 });
    await expect(notificationCard(page, secondTitle)).toBeVisible();
  } finally {
    await sql`delete from public.notification where id in (${activity}, ${second}, ${otherGroup}, ${personal.notificationId})`;
  }
});

test('formats older group notification dates in German and clamps clock skew @nightly @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(120_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const sql = db();
  const [preference] = await sql`select language from public.user_preference
    where user_id=${seed.userId}::uuid`;
  const oldTitle = 'Workshop im Februar';
  const newTitle = 'Neue Gruppenaktivität';
  const older = await seedGroupActivity(
    e2eRun.prefix,
    seed.groupId,
    oldTitle,
    new Date('2024-02-14T12:00:00Z')
  );
  const recent = await seedGroupActivity(
    e2eRun.prefix,
    seed.groupId,
    newTitle,
    new Date(Date.now() + 5 * 60_000)
  );
  try {
    await sql`update public.user_preference set language='de' where user_id=${seed.userId}::uuid`;
    await page.goto(`/group/${seed.groupId}/notifications`, { waitUntil: 'domcontentloaded' });
    await waitForAppReady(page);
    await expect(page.getByPlaceholder('Benachrichtigungen suchen...')).toBeVisible({
      timeout: 35_000,
    });
    await expect(notificationCard(page, oldTitle).getByText(/^14\.\s+Feb\.?$/)).toBeVisible({
      timeout: 35_000,
    });
    await expect(
      notificationCard(page, newTitle).getByText('Gerade eben', { exact: true })
    ).toBeVisible();
  } finally {
    await sql.begin(async tx => {
      await tx`delete from public.notification where id in (${older}, ${recent})`;
      await tx`update public.user_preference set language=${preference.language}
        where user_id=${seed.userId}::uuid`;
    });
  }
});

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
