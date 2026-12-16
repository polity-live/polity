import { expect, test } from '../fixtures/test';
import { db } from '../fixtures/db';
import { waitForAppReady } from '../fixtures/readiness';
import { seedCreatePrerequisites } from '../fixtures/seed';
import { fillMinimalAgendaItem, gotoAgendaItem } from './helpers';
import { submitSmokeAndExpectCreated } from './smoke-expectations';

test.describe('create/agenda-item', () => {
  test('creates a minimal agenda item @pr @critical @mobile', async ({
    createFlowPage,
    e2eRun,
    page,
    seed,
  }) => {
    await gotoAgendaItem(createFlowPage, seed);
    await fillMinimalAgendaItem(createFlowPage, e2eRun.prefix);
    await expect
      .poll(() =>
        page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth
        )
      )
      .toBeLessThanOrEqual(1);
    await submitSmokeAndExpectCreated(createFlowPage, {
      kind: 'agendaItem',
      prefix: e2eRun.prefix,
      seed,
    });
  });

  test('exposes and updates the selected type opened by agenda shortcuts @pr @mobile', async ({
    page,
    seed,
  }) => {
    const agenda = `/event/${seed.eventId}/agenda`;
    for (const [action, type] of [
      ['agendas.toolbar.item.create', null],
      ['agendas.toolbar.election.create', 'election'],
      ['agendas.toolbar.vote.create', 'vote'],
    ] as const) {
      await page.goto(agenda);
      await waitForAppReady(page);
      await page.locator(`[data-action-id="${action}"]`).click();
      await expect
        .poll(() => {
          const { pathname, searchParams } = new URL(page.url());
          return { pathname, eventId: searchParams.get('eventId'), type: searchParams.get('type') };
        })
        .toEqual({ pathname: '/create/agenda-item', eventId: seed.eventId, type });
      await expect(
        page.getByRole('heading', { name: 'Create Agenda Item', exact: true })
      ).toBeVisible();
      await expect(page.locator('[data-create-field="event"]')).toContainText(seed.eventTitle);
      await expect(page.locator(`[data-create-option="${type ?? 'discussion'}"]`)).toHaveAttribute(
        'aria-pressed',
        'true'
      );
    }

    await page.locator('[data-create-option="speech"]').press('Space');
    await expect(page.locator('[data-create-option="speech"]')).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(page.locator('[data-create-option="vote"]')).toHaveAttribute(
      'aria-pressed',
      'false'
    );
  });

  test('saves an agenda item to a replacement for the event preselected by the route @pr @mobile', async ({
    createFlowPage,
    e2eRun,
    page,
    seed,
  }) => {
    const alternate = await seedCreatePrerequisites(`${e2eRun.prefix}-alternate`, seed.userId);
    e2eRun.registerActorId(alternate.extraUserId);
    for (const [key, id] of Object.entries(alternate)) {
      if (key.endsWith('Id') && key !== 'userId' && key !== 'extraUserId') {
        e2eRun.registerEntityId(id);
      }
    }

    await gotoAgendaItem(createFlowPage, seed);
    const eventField = createFlowPage.form.field('event');
    await expect(eventField).toContainText(seed.eventTitle);
    await eventField.getByRole('button', { name: `Remove ${seed.eventTitle}` }).click();
    await createFlowPage.selectTypeahead('event', alternate.eventTitle, {
      entityType: 'event',
      entityId: alternate.eventId,
    });
    await expect(eventField).toContainText(alternate.eventTitle);
    await fillMinimalAgendaItem(createFlowPage, e2eRun.prefix);
    await createFlowPage.submitAndWaitReady();
    const openAgenda = page.getByRole('link', { name: 'Open agenda' });
    await expect(openAgenda).toHaveAttribute(
      'href',
      new RegExp(`^/event/${alternate.eventId}/agenda/`)
    );

    const title = `${e2eRun.prefix} Created Agenda Item`;
    await expect
      .poll(async () => {
        const rows = await db()`
          select event_id::text from public.agenda_item
          where creator_id = ${seed.userId}::uuid and title = ${title}
        `;
        return rows.map(row => row.event_id);
      })
      .toEqual([alternate.eventId]);

    await openAgenda.click();
    await expect(page.getByRole('dialog', { name: 'Created' })).toBeHidden({ timeout: 30_000 });
    const agendaHeading = page.getByRole('heading', { name: title, exact: true });
    await expect(agendaHeading).toBeVisible();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(page);
    await expect(agendaHeading).toBeVisible();
  });
});
