import { expect, test } from '../fixtures/test';
import { waitForAppReady } from '../fixtures/readiness';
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
});
