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
  const firstDropTarget = page.locator(`[data-agenda-drop-id="${seed.agendaItemId}"]`);
  await firstDropTarget.scrollIntoViewIfNeeded();
  await budgetHandle.scrollIntoViewIfNeeded();
  const sourceBox = await budgetHandle.boundingBox();
  const targetBox = await firstDropTarget.boundingBox();
  if (!sourceBox || !targetBox) throw new Error('Agenda drag source or drop target is not visible');

  await page.mouse.move(sourceBox.x + sourceBox.width / 2, sourceBox.y + sourceBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(targetBox.x + targetBox.width / 2, targetBox.y + targetBox.height / 4, {
    steps: 20,
  });
  await page.mouse.up();

  await expect
    .poll(async () => {
      const rows = await sql`
        select id::text, order_index
        from public.agenda_item
        where id in (
          ${seed.agendaItemId}::uuid,
          ${items[0]!.id}::uuid,
          ${items[1]!.id}::uuid
        )
        order by order_index, id
      `;
      return rows.map(row => row.id);
    })
    .toEqual([items[1]!.id, seed.agendaItemId, items[0]!.id]);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  await expect
    .poll(async () =>
      page
        .locator('[data-agenda-item-id]')
        .evaluateAll(nodes =>
          nodes.slice(0, 3).map(node => node.getAttribute('data-agenda-item-id'))
        )
    )
    .toEqual([items[1]!.id, seed.agendaItemId, items[0]!.id]);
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
    .poll(async () => {
      const rows =
        await db()`select id::text from public.agenda_item where event_id = ${seed.eventId}::uuid order by order_index, id`;
      return rows.map(row => row.id);
    })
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
  await firstItemHandle.click();
  await expect(moveUp).toBeDisabled();
});
