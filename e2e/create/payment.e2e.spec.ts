import { expect, test } from '../fixtures/test';
import { gotoReady } from '../fixtures/domains/groups';
import { fillMinimalPayment, gotoPayment } from './helpers';
import { submitSmokeAndExpectCreated } from './smoke-expectations';

test.describe('create/payment', () => {
  test('creates a minimal payment @nightly @mobile', async ({ createFlowPage, e2eRun, seed }) => {
    await gotoPayment(createFlowPage, seed, 'one_page', true, 'income');
    await fillMinimalPayment(createFlowPage, seed, e2eRun.prefix);
    await submitSmokeAndExpectCreated(createFlowPage, {
      kind: 'payment',
      prefix: e2eRun.prefix,
      seed,
    });
  });

  test('shows a readable count in the empty transaction list @pr @mobile', async ({
    page,
    seed,
  }) => {
    await gotoReady(page, `/group/${seed.groupId}/operation#payments`);
    await expect(
      page.locator('#payments').getByText('0 of 0 payments shown', { exact: true })
    ).toBeVisible();
  });

  test('keeps both group payment actions visible on a narrow screen @pr @mobile', async ({
    page,
    seed,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    const operationRoute = `/group/${seed.groupId}/operation#payments`;
    const payments = page.locator('#payments');
    const addIncome = payments.getByRole('link', { name: 'Add Income', exact: true });
    const addExpense = payments.getByRole('link', { name: 'Add Expense', exact: true });

    await gotoReady(page, operationRoute);
    await payments.evaluate(section => section.scrollIntoView({ block: 'start' }));
    await expect(addIncome).toBeInViewport({ ratio: 1 });
    await expect(addExpense).toBeInViewport({ ratio: 1 });
    await expect
      .poll(() =>
        addExpense.evaluate(link => {
          const header = link.closest('[data-slot="card-header"]');
          if (!header) return false;
          const linkBounds = link.getBoundingClientRect();
          const headerBounds = header.getBoundingClientRect();
          return linkBounds.left >= headerBounds.left && linkBounds.right <= headerBounds.right;
        })
      )
      .toBe(true);

    await addExpense.click();
    await expect(page).toHaveURL(
      url =>
        url.pathname === '/create/payment' &&
        url.searchParams.get('groupId') === seed.groupId &&
        url.searchParams.get('direction') === 'expense' &&
        url.searchParams.get('returnSection') === 'payments'
    );
    await gotoReady(page, operationRoute);
    await addIncome.click();
    await expect(page).toHaveURL(
      url =>
        url.pathname === '/create/payment' &&
        url.searchParams.get('groupId') === seed.groupId &&
        url.searchParams.get('direction') === 'income' &&
        url.searchParams.get('returnSection') === 'payments'
    );
  });
});
