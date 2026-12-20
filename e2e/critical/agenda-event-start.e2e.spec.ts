import { expect, test } from '../fixtures/test';
import { db } from '../fixtures/db';
import { waitForAppReady } from '../fixtures/readiness';

test('starts an event and its first agenda item and restores both after reload @pr @mobile @critical', async ({
  page,
  seed,
}) => {
  test.setTimeout(180_000);
  const sql = db();

  await page.goto(`/event/${seed.eventId}/agenda/${seed.agendaItemId}`);
  await waitForAppReady(page);
  const start = page.locator('[data-action-id="agendas.toolbar.item.start"]');
  await expect(start).toBeEnabled({ timeout: 30_000 });
  await start.click();

  await expect
    .poll(
      async () => {
        const [state] = await sql`
          select event.status as event_status, item.status as item_status, event.current_agenda_item_id
          from public.event event
          join public.agenda_item item on item.event_id = event.id
          where event.id = ${seed.eventId}::uuid and item.id = ${seed.agendaItemId}::uuid
        `;
        return state;
      },
      { timeout: 60_000 }
    )
    .toMatchObject({
      event_status: expect.stringMatching(/^(active|in-progress)$/),
      item_status: expect.stringMatching(/^(active|in-progress)$/),
      current_agenda_item_id: seed.agendaItemId,
    });

  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  await expect(page.locator('[data-action-id="agendas.toolbar.item.complete"]')).toBeVisible({
    timeout: 30_000,
  });
  await expect(
    page.getByRole('heading', { name: seed.agendaItemTitle, exact: true })
  ).toBeVisible();
});
