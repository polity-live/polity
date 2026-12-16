import { expect, test } from '../fixtures/test';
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
});
