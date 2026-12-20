import { db } from './fixtures/db';
import { waitForAppReady } from './fixtures/readiness';
import { deterministicE2EUuid } from './fixtures/run';
import { expect, test } from './fixtures/test';

test('opens the cohost group and returns to the hosted event @pr', async ({ page, seed }) => {
  await db()`
    insert into public.event_cohost_group (id, event_id, group_id, inviting_group_id, status, created_at)
    values (${deterministicE2EUuid(`cohost:${seed.eventId}`)}::uuid, ${seed.eventId}::uuid,
      ${seed.linkedGroupId}::uuid, ${seed.groupId}::uuid, 'accepted', now())
    on conflict (id) do nothing
  `;

  const eventPath = `/event/${seed.eventId}`;
  const groupPath = `/group/${seed.linkedGroupId}`;
  await page.goto(eventPath);
  await waitForAppReady(page);
  const cohostLink = page.locator('[data-action-id="events.wiki.open.cohost"]');
  await expect(cohostLink).toHaveText(seed.linkedGroupName);
  await expect(cohostLink).toHaveAttribute('href', groupPath);
  await cohostLink.press('Enter');
  await expect(page).toHaveURL(new RegExp(`${groupPath}/?$`));

  await page.goto(`${groupPath}/events?tab=manage`);
  await waitForAppReady(page);
  const eventLink = page.locator('[data-action-id="groups.cohosts.open.event"]');
  await expect(eventLink).toContainText(seed.eventTitle);
  await expect(eventLink).toHaveAttribute('href', eventPath);
  await eventLink.press('Enter');
  await expect(page).toHaveURL(new RegExp(`${eventPath}/?$`));
});
