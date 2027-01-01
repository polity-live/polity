import type { Locator, Page } from '@playwright/test';
import { db } from './fixtures/db';
import { gotoReady, openGroupActorPage } from './fixtures/domains/groups';
import { deterministicE2EUuid } from './fixtures/run';
import { expect, test } from './fixtures/test';

const subscriptionButton = (page: Page) =>
  page.locator('[data-action-id="groups.wiki.toggle.subscription"]');

const subscriberCount = (page: Page) => page.getByText(/^Subscribers?$/).locator('..');

test('follows a group, sees its updates and manages the subscription from two accounts @nightly @mobile', async ({
  browser,
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(300_000);
  const viewport = { width: 320, height: 740 };
  if (isMobile) await page.setViewportSize(viewport);
  const activate = async (item: Locator) => {
    await expect(item).toBeEnabled({ timeout: 30_000 });
    if (isMobile) {
      await item.evaluate(element =>
        element.scrollIntoView({ block: 'center', inline: 'nearest' })
      );
      await item.tap({ timeout: 25_000 });
    } else {
      await item.press('Enter');
    }
  };
  const actor = e2eRun.actor('group-subscription-follower');
  const follower = await openGroupActorPage(
    browser,
    actor,
    isMobile ? { hasTouch: true, isMobile: true, viewport } : undefined
  );
  const sql = db();
  const group = `/group/${seed.groupId}`;
  const subscriptions = `/user/${actor.id}/subscriptions`;
  const notificationText = `E2E Test Actor has subscribed to ${seed.groupName}`;
  const updateId = deterministicE2EUuid(
    `${seed.groupId}:${test.info().project.name}:followed-group-update`
  );
  const updateTitle = `${seed.groupName} activity update`;
  const storedCount = async () => {
    const [row] = await sql`select subscriber_count as total,
      (select count(*)::int from public.subscriber where group_id=${seed.groupId}) as rows
      from public."group" where id=${seed.groupId}`;
    return row;
  };
  const activityUpdate = follower.page
    .getByTestId('timeline-rail-column')
    .getByRole('article')
    .filter({ has: follower.page.getByRole('link', { name: updateTitle, exact: true }) });
  const groupFilter = follower.page.locator(
    '[data-action-id="payments.subscription-filter.groups"]'
  );
  const groupRow = follower.page.getByRole('row').filter({ hasText: seed.groupName });

  try {
    await sql`insert into public.timeline_event
      (id, event_type, entity_type, entity_id, content_type, title, group_id, actor_id, created_at)
      values (${updateId}, 'group_updated', 'group', ${seed.groupId}, 'group',
        ${updateTitle}, ${seed.groupId}, ${seed.userId}, now())`;

    await gotoReady(page, group);
    await expect(subscriptionButton(page)).toHaveAccessibleName('Subscribe');
    await activate(subscriptionButton(page));
    await expect.poll(storedCount, { timeout: 30_000 }).toEqual({ total: 1, rows: 1 });

    await gotoReady(follower.page, group);
    await expect(subscriptionButton(follower.page)).toHaveAccessibleName('Subscribe');
    await expect
      .soft(subscriberCount(follower.page))
      .toHaveText(/^\s*1\s*Subscribers?\s*$/, { timeout: 5000 });
    await activate(subscriptionButton(follower.page));
    await expect(subscriptionButton(follower.page)).toHaveAccessibleName('Unsubscribe');
    await expect.poll(storedCount, { timeout: 30_000 }).toEqual({ total: 2, rows: 2 });
    await expect
      .soft(subscriberCount(follower.page))
      .toHaveText(/^\s*2\s*Subscribers\s*$/, { timeout: 5000 });
    await expect(subscriberCount(page)).toHaveText(/^\s*2\s*Subscribers\s*$/, { timeout: 30_000 });

    await gotoReady(page, '/notifications');
    const notice = page.locator('[data-slot="notification-list-item"]').filter({
      hasText: notificationText,
      has: page.locator(`a[href="/user/${actor.id}"]`),
    });
    await expect(notice.getByRole('link', { name: 'New Subscriber' })).toBeVisible({
      timeout: 35_000,
    });
    await activate(notice.getByRole('link', { name: 'New Subscriber' }));
    await expect(page).toHaveURL(new RegExp(`/group/${seed.groupId}(?:[/?#]|$)`));

    await gotoReady(follower.page, '/home');
    await expect(activityUpdate.getByText('Following', { exact: true })).toBeVisible({
      timeout: 45_000,
    });
    await gotoReady(follower.page, subscriptions);
    await expect(groupFilter).toHaveText('Groups (1)', { timeout: 35_000 });
    await activate(groupFilter);
    await expect(groupFilter).toHaveAttribute('aria-selected', 'true');
    const search = follower.page.getByPlaceholder('Search subscriptions...');
    await search.fill('no matching subscriptions qa');
    await expect(
      follower.page.getByText('No subscriptions match the current filters.')
    ).toBeVisible();
    const groupLink = groupRow.getByRole('link', { name: seed.groupName, exact: true });
    await activate(follower.page.getByRole('button', { name: 'Clear search', exact: true }));
    await expect(search).toHaveValue('');
    await expect(search).toBeFocused();
    await expect(groupLink).toBeVisible();
    await follower.page.keyboard.type(seed.groupName);
    await expect(search).toHaveValue(seed.groupName);
    await expect(groupLink).toHaveAttribute('href', group);
    await activate(groupLink);
    await expect(subscriptionButton(follower.page)).toHaveAccessibleName('Unsubscribe', {
      timeout: 35_000,
    });

    await activate(subscriptionButton(page));
    await expect.poll(storedCount, { timeout: 30_000 }).toEqual({ total: 1, rows: 1 });
    await expect(subscriberCount(follower.page)).toHaveText(/^\s*1\s*Subscribers?\s*$/, {
      timeout: 30_000,
    });

    await gotoReady(follower.page, subscriptions);
    await activate(groupRow.locator('[data-action-id="payments.subscriptions.remove"]'));
    await expect.poll(storedCount, { timeout: 30_000 }).toEqual({ total: 0, rows: 0 });
    await expect(groupRow).toHaveCount(0);
    await gotoReady(follower.page, subscriptions);
    await expect(groupFilter).toHaveText('Groups (0)');
    await expect(groupRow).toHaveCount(0);
    await gotoReady(follower.page, '/home');
    await expect(activityUpdate.getByText('Discover', { exact: true })).toBeVisible({
      timeout: 35_000,
    });
    await expect(activityUpdate.getByText('Following', { exact: true })).toHaveCount(0);
    await gotoReady(follower.page, group);
    await expect(subscriptionButton(follower.page)).toHaveAccessibleName('Subscribe', {
      timeout: 35_000,
    });
    await expect(subscriberCount(follower.page)).toHaveText(/^\s*0\s*Subscribers\s*$/);
  } finally {
    await sql`delete from public.timeline_event where id=${updateId} and group_id=${seed.groupId}`;
    await sql`delete from public.subscriber where group_id=${seed.groupId}
      and subscriber_id in (${seed.userId}, ${actor.id})`;
    await follower.close();
  }
});
