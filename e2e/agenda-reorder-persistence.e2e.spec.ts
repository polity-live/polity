import { expect, test } from './fixtures/test';
import { db } from './fixtures/db';
import { waitForAppReady } from './fixtures/readiness';
import { seedAgendaSequence } from './fixtures/domains/governance';

test('reorders agenda items and persists the sequence after reload @pr', async ({
  e2eRun,
  page,
  seed,
}) => {
  const sql = db();
  const items = await seedAgendaSequence(sql, e2eRun, seed, ['Housing', 'Budget']);

  await page.goto(`/event/${seed.eventId}/agenda`);
  await waitForAppReady(page);

  const budget = page.locator(`[data-agenda-item-id="${items[1]!.id}"]`);
  const budgetHandle = budget.locator('[data-action-id="agendas.event-agenda.item.drag"]');
  const agendaOrder = () =>
    page
      .locator('[data-agenda-item-id]')
      .evaluateAll(nodes =>
        nodes.slice(0, 3).map(node => node.getAttribute('data-agenda-item-id'))
      );
  const moveUp = async () => {
    await budgetHandle.press('Enter');
    const action = page.locator('[data-action-id="agendas.event-agenda.item.move-up"]');
    await expect(action).toBeVisible();
    await action.press('Enter');
  };
  const persistedAgendaOrder = async () => {
    const rows = await sql`
      select id::text from public.agenda_item
      where event_id = ${seed.eventId}::uuid
      order by order_index, id
    `;
    return rows.map(row => row.id);
  };
  const intermediateOrder = [seed.agendaItemId, items[1]!.id, items[0]!.id];
  const finalOrder = [items[1]!.id, seed.agendaItemId, items[0]!.id];
  await moveUp();
  await expect.poll(persistedAgendaOrder, { timeout: 30_000 }).toEqual(intermediateOrder);
  await expect.poll(agendaOrder).toEqual(intermediateOrder);
  await moveUp();
  await expect.poll(persistedAgendaOrder, { timeout: 30_000 }).toEqual(finalOrder);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  await expect.poll(agendaOrder).toEqual(finalOrder);

  await page.goto(`/event/${seed.eventId}/settings`);
  await waitForAppReady(page);
  await page.getByRole('tab', { name: 'Agenda', exact: true }).click();
  const detailPath = `/event/${seed.eventId}/agenda/${items[1]!.id}`;
  const detailLink = page.locator(
    `[data-action-id="events.agenda-settings.open.item"][href="${detailPath}"]`
  );
  await detailLink.focus();
  await expect(detailLink).toBeFocused();
  await detailLink.press('Enter');
  await expect(page).toHaveURL(new RegExp(`${detailPath}$`));
});

test('reorders an agenda item with keyboard or touch and saves its new position @pr @mobile', async ({
  browser,
  e2eRun,
  e2eUser,
  page,
  seed,
}, testInfo) => {
  const [housing, budget] = await seedAgendaSequence(db(), e2eRun, seed, ['Housing', 'Budget']);
  await page.goto(`/event/${seed.eventId}/agenda`);
  await waitForAppReady(page);

  const budgetRow = page.locator(`[data-agenda-item-id="${budget!.id}"]`);
  const reorderHandle = budgetRow.locator('[data-action-id="agendas.event-agenda.item.drag"]');
  const moveUp = page.getByRole('button', { name: 'Move up' });
  const moveDown = page.getByRole('button', { name: 'Move down' });
  if (testInfo.project.use.hasTouch) {
    await reorderHandle.tap();
    await expect(moveDown).toBeDisabled({ timeout: 5_000 });
    await moveUp.tap();
  } else {
    await reorderHandle.focus();
    await page.keyboard.press('Space');
    await expect(moveUp).toBeVisible({ timeout: 5_000 });
    await expect(moveDown).toBeDisabled();
    await expect(moveUp).toBeFocused();
    await page.keyboard.press('Enter');
  }

  const ids = page.locator('[data-agenda-item-id]');
  const order = [seed.agendaItemId, budget!.id, housing!.id];
  await expect
    .poll(async () =>
      ids.evaluateAll(nodes => nodes.map(node => node.getAttribute('data-agenda-item-id')))
    )
    .toEqual(order);
  await expect
    .poll(
      async () => {
        const rows =
          await db()`select id::text from public.agenda_item where event_id = ${seed.eventId}::uuid order by order_index, id`;
        return rows.map(row => row.id);
      },
      { timeout: 30_000 }
    )
    .toEqual(order);

  const secondSession = await browser.newContext({ storageState: e2eUser.storageStatePath });
  try {
    const secondPage = await secondSession.newPage();
    await secondPage.goto(page.url());
    await waitForAppReady(secondPage);
    await expect(secondPage.locator('[data-agenda-item-id]')).toHaveCount(order.length);
    await expect
      .poll(() =>
        secondPage
          .locator('[data-agenda-item-id]')
          .evaluateAll(nodes => nodes.map(node => node.getAttribute('data-agenda-item-id')))
      )
      .toEqual(order);
  } finally {
    await secondSession.close();
  }

  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  await expect
    .poll(async () =>
      ids.evaluateAll(nodes => nodes.map(node => node.getAttribute('data-agenda-item-id')))
    )
    .toEqual(order);

  if (testInfo.project.use.hasTouch) {
    await reorderHandle.tap();
    await moveDown.tap();
  } else {
    await reorderHandle.focus();
    await page.keyboard.press('Space');
    await expect(moveUp).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(moveDown).toBeFocused();
    await page.keyboard.press('Enter');
  }
  await expect
    .poll(() =>
      ids.evaluateAll(nodes => nodes.map(node => node.getAttribute('data-agenda-item-id')))
    )
    .toEqual([seed.agendaItemId, housing!.id, budget!.id]);

  const firstItemHandle = page.locator(
    `[data-agenda-item-id="${seed.agendaItemId}"] [data-action-id="agendas.event-agenda.item.drag"]`
  );
  await expect(moveUp).toHaveCount(0);
  await firstItemHandle.click();
  await expect(moveUp).toBeDisabled();
});
