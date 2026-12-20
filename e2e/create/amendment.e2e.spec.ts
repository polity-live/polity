import { test, expect } from '../fixtures/test';
import { db } from '../fixtures/db';
import { gotoReady } from '../fixtures/domains/groups';
import { applyOptionalVideoUrl, fillMinimalAmendment, gotoAmendment } from './helpers';
import { submitSmokeAndExpectCreated } from './smoke-expectations';

test.describe('create/amendment', () => {
  test('accepts a title video URL @nightly', async ({ createFlowPage, e2eRun }) => {
    await gotoAmendment(createFlowPage);
    await expect(applyOptionalVideoUrl(createFlowPage.page, 'media', e2eRun.prefix)).resolves.toBe(
      true
    );
  });

  test('creates a targeted amendment @pr @critical @mobile', async ({
    createFlowPage,
    e2eRun,
    isMobile,
    seed,
  }) => {
    test.setTimeout(240_000);
    if (isMobile) await createFlowPage.page.setViewportSize({ width: 320, height: 740 });
    await gotoAmendment(createFlowPage);
    await fillMinimalAmendment(createFlowPage, e2eRun.prefix);
    const page = createFlowPage.page;
    await page.getByPlaceholder('Select start group...').fill(seed.groupName);
    await page.locator(`[data-typeahead-entity-id="${seed.groupId}"]:visible`).click();
    await page.getByPlaceholder('Find target group...').fill(seed.groupName);
    await page.locator(`[data-typeahead-entity-id="${seed.groupId}"]:visible`).click();
    await expect(page).toHaveURL(url => url.searchParams.get('targetGroupId') === seed.groupId);
    await expect(
      page.getByRole('heading', { name: 'Target Group', level: 4, exact: true })
    ).toBeVisible({
      timeout: 35_000,
    });
    await submitSmokeAndExpectCreated(createFlowPage, {
      kind: 'amendment',
      prefix: e2eRun.prefix,
    });

    const sql = db();
    const title = `${e2eRun.prefix} Created Amendment`;
    const [amendment] = await sql`
      select id,group_id,document_id from public.amendment
      where title=${title} and created_by_id=${seed.userId}`;
    expect(amendment).toMatchObject({
      group_id: seed.groupId,
      document_id: expect.any(String),
    });
    await gotoReady(page, `/amendment/${amendment.id}`);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible({
      timeout: 45_000,
    });
  });
});
