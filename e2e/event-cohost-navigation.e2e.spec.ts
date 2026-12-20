import { db } from './fixtures/db';
import { gotoReady } from './fixtures/domains/groups';
import { waitForAppReady } from './fixtures/readiness';
import { expect, test } from './fixtures/test';

test('sends and accepts a cohost invitation, navigates both ways and ends cohosting @pr @mobile', async ({
  page,
  seed,
}) => {
  test.setTimeout(180_000);

  const sql = db();
  await sql`update public.event set event_type = 'open' where id = ${seed.eventId}::uuid`;

  const eventPath = `/event/${seed.eventId}`;
  const groupPath = `/group/${seed.linkedGroupId}`;
  const manageRoute = `${groupPath}/events?tab=manage`;
  const readInvitationStatus = async () => {
    const [row] = await sql`
      select status from public.event_cohost_group
      where event_id = ${seed.eventId}::uuid and group_id = ${seed.linkedGroupId}::uuid
    `;
    return row?.status ?? null;
  };

  await gotoReady(page, `${eventPath}/settings`);
  await page
    .getByRole('textbox', { name: 'Select groups to invite as co-hosts' })
    .fill(seed.linkedGroupName);
  await page.locator(`[data-typeahead-result="${seed.linkedGroupName}"]`).click();
  await page.locator('[data-action-id="events.cohosts.send.invitation"]').click();
  await expect.poll(readInvitationStatus, { timeout: 60_000 }).toBe('pending');

  await gotoReady(page, manageRoute);
  const eventLink = page.getByRole('link', { name: seed.eventTitle, exact: true });
  await expect(eventLink).toHaveAttribute('href', eventPath, { timeout: 60_000 });
  await page.locator('[data-action-id="groups.cohosts.accept.invitation"]').click();
  await expect.poll(readInvitationStatus, { timeout: 60_000 }).toBe('accepted');
  await expect(page.locator('[data-action-id="groups.cohosts.end.hosting"]')).toBeVisible();
  await eventLink.press('Enter');
  await expect(page).toHaveURL(new RegExp(`${eventPath}/?$`));

  await waitForAppReady(page);
  const cohostLink = page.locator('[data-action-id="events.wiki.open.cohost"]');
  await expect(cohostLink).toHaveText(seed.linkedGroupName, { timeout: 30_000 });
  await expect(cohostLink).toHaveAttribute('href', groupPath);
  await cohostLink.press('Enter');
  await expect(page).toHaveURL(new RegExp(`${groupPath}/?$`));

  await gotoReady(page, manageRoute);
  await expect(eventLink).toHaveAttribute('href', eventPath, { timeout: 60_000 });
  await page.locator('[data-action-id="groups.cohosts.end.hosting"]').click();
  await expect.poll(readInvitationStatus, { timeout: 60_000 }).toBeNull();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  await expect(page.getByRole('tab', { name: 'Manage', selected: true })).toBeVisible();
  await expect(eventLink).toHaveCount(0);
});
