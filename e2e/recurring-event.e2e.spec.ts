import { expect, test } from './fixtures/test';
import { gotoReady } from './fixtures/domains/groups';
import { db } from './fixtures/db';
import { fillMinimalEvent, gotoEvent } from './create/helpers';
import { submitSmokeAndExpectCreated } from './create/smoke-expectations';

test('creates a weekly recurring event and persists generated series fields @pr', async ({
  createFlowPage,
  e2eRun,
  seed,
}) => {
  await gotoEvent(createFlowPage, seed, 'one_page', {
    eventType: 'open',
    withGroup: true,
    time: 'valid',
  });
  await fillMinimalEvent(createFlowPage, e2eRun.prefix);
  await createFlowPage.page
    .locator('[data-create-field="time-series"]')
    .getByRole('radio', { name: /Weekly/i })
    .click();
  const weekday = createFlowPage.page
    .locator('[data-create-field="time-series"] [data-create-option="1"]')
    .filter({ visible: true });
  await expect(weekday).toBeVisible();
  await weekday.click();
  await submitSmokeAndExpectCreated(createFlowPage, {
    kind: 'event',
    prefix: e2eRun.prefix,
  });

  const rows = await db()`
    select is_recurring, recurrence_pattern, recurrence_rule, timezone
    from public.event
    where title = ${`${e2eRun.prefix} Created Event`}
    limit 1
  `;
  expect(rows[0]).toMatchObject({
    is_recurring: true,
    recurrence_pattern: 'weekly',
    timezone: 'Europe/Berlin',
  });
  expect(rows[0]?.recurrence_rule).toMatch(
    /^DTSTART;TZID=Europe\/Berlin:\d{8}T\d{6}\nRRULE:FREQ=WEEKLY/
  );
});

test('changes a saved weekly series and clears its recurrence fields when stopped @pr @mobile', async ({
  page,
  seed,
}) => {
  test.setTimeout(180_000);
  const sql = db();
  const eventPath = `/event/${seed.eventId}`;
  await sql`
    update public.event set is_recurring = true, recurrence_pattern = 'weekly',
      recurrence_interval = 1, recurrence_days = array[0],
      recurrence_rule = 'FREQ=WEEKLY;BYDAY=MO'
    where id = ${seed.eventId}::uuid
  `;
  const recurrence = async () => {
    const [row] = await sql`
      select is_recurring, recurrence_pattern, recurrence_interval, recurrence_days, recurrence_rule
      from public.event where id = ${seed.eventId}::uuid
    `;
    return row;
  };
  const openSeries = async () => {
    await gotoReady(page, `${eventPath}/settings`);
    await page.getByRole('tab', { name: 'Time & series', exact: false }).click();
    return page.getByRole('tabpanel');
  };
  const save = async () => {
    await page.locator('[data-action-id="events.edit.save"]').click();
    await expect(page).toHaveURL(url => url.pathname === eventPath, { timeout: 30_000 });
  };

  let form = await openSeries();
  const interval = form.getByRole('spinbutton');
  await expect(interval).toHaveValue('1');
  await interval.fill('2');
  await form.locator('[data-create-option="0"]').click();
  await form.locator('[data-create-option="2"]').click();
  await save();
  await expect.poll(recurrence).toMatchObject({
    is_recurring: true,
    recurrence_pattern: 'weekly',
    recurrence_interval: 2,
    recurrence_days: [2],
    recurrence_rule: expect.stringMatching(/FREQ=WEEKLY/),
  });
  const rule = String((await recurrence()).recurrence_rule);
  expect(rule).toContain('INTERVAL=2');
  expect(rule).toContain('BYDAY=WE');
  expect(rule).not.toContain('BYDAY=MO');

  form = await openSeries();
  await expect(form.getByRole('spinbutton')).toHaveValue('2');
  await expect(form.locator('[data-create-option="2"]')).toHaveAttribute('aria-pressed', 'true');
  await form.locator('#recurring-none').click();
  await save();
  await expect.poll(recurrence).toEqual({
    is_recurring: false,
    recurrence_pattern: null,
    recurrence_interval: null,
    recurrence_days: null,
    recurrence_rule: null,
  });
  form = await openSeries();
  await expect(form.locator('#recurring-none')).toBeChecked();
  await expect(form.getByRole('spinbutton')).toHaveCount(0);
});
