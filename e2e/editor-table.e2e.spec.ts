import type { Locator, Page } from '@playwright/test';
import { db } from './fixtures/db';
import { governanceEntityId } from './fixtures/domains/governance';
import { gotoReady } from './fixtures/domains/groups';
import { expect, test } from './fixtures/test';

const activate = (item: Locator, mobile: boolean) => (mobile ? item.tap() : item.click());
const cells = (page: Page) =>
  page
    .locator('[data-slate-editor="true"] tbody tr')
    .locator('td[data-slate-node], th[data-slate-node]');

interface StoredTable {
  type: 'table';
  children: { children: { background?: string }[] }[];
}

async function readStoredTable(documentId: string) {
  const [row] = await db()<{ content: StoredTable[] | null }[]>`
    select content from public.document where id = ${documentId}::uuid
  `;
  return row?.content?.find(node => node.type === 'table');
}

test('inserts a native editor table, changes row and column structure and reloads the document @nightly @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(215_000);
  const sql = db();
  const documentId = governanceEntityId(e2eRun, 'native-editor-table');
  const collab = governanceEntityId(e2eRun, 'native-editor-table-owner');
  const paragraph = { type: 'p', children: [{ text: 'QA table companion paragraph' }] };
  await sql`insert into public.document(id,content) values (${documentId}::uuid,${sql.json([paragraph])})`;
  await sql`insert into public.document_collaborator(id,document_id,user_id,status,visibility)
            values (${collab}::uuid,${documentId}::uuid,${seed.userId}::uuid,'active','private')`;
  const stored = () => readStoredTable(documentId);
  const shape = async () => (await stored())?.children.map(row => row.children.length);
  const editor = page.locator('[data-slate-editor="true"]');
  const button = (name: string) =>
    page.getByRole('button', { name, exact: true }).filter({ visible: true });
  const enable = (name: string) => activate(button(name), isMobile);
  const menu = (name: string) =>
    page.getByRole('menuitem', { name, exact: true }).filter({ visible: true });
  const submenu = async (label: string) => {
    const entry = menu(label);
    if (isMobile) await entry.tap();
    else {
      await entry.focus();
      await entry.press('ArrowRight');
    }
  };
  const inCell = async () => {
    const cell = cells(page).first();
    await activate(cell, isMobile);
    await expect(cell).toBeVisible();
  };
  const persist = async (expected: number[]) =>
    expect.poll(shape, { timeout: 25_000 }).toEqual(expected);

  try {
    await gotoReady(page, `/user/${seed.userId}/editor/${documentId}`);
    await expect(editor).toContainText(paragraph.children[0].text, { timeout: 25_000 });
    await editor.focus();
    await editor.press('Control+End');
    await enable('Table');
    await submenu('Table');
    const picker = page.locator('[data-action-id="shared.table-size.dimensions.choose"]:visible');
    if (isMobile)
      await picker.locator('[data-table-size-row="2"][data-table-size-column="2"]').tap();
    else {
      await picker.press('ArrowDown');
      await picker.press('ArrowDown');
      await picker.press('ArrowRight');
      await picker.press('Enter');
    }
    await persist([2, 2]);
    await expect(cells(page)).toHaveCount(4);
    await page.keyboard.press('Escape');

    await inCell();
    await enable('Insert row before');
    await persist([2, 2, 2]);
    await inCell();
    await enable('Insert row after');
    await persist([2, 2, 2, 2]);
    await inCell();
    await enable('Delete row');
    await persist([2, 2, 2]);
    await inCell();
    await enable('Insert column before');
    await persist([3, 3, 3]);
    await inCell();
    await enable('Insert column after');
    await persist([4, 4, 4]);
    await inCell();
    await enable('Delete column');
    await persist([3, 3, 3]);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(cells(page)).toHaveCount(9, { timeout: 25_000 });
    await inCell();
    await enable('Delete table');
    await expect.poll(stored, { timeout: 25_000 }).toBeUndefined();
    await expect(editor).toContainText(paragraph.children[0].text);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(editor).toContainText(paragraph.children[0].text, { timeout: 25_000 });
    await expect(editor.locator('table')).toHaveCount(0);
  } finally {
    await sql`delete from public.document where id=${documentId}::uuid`;
  }
});

test('merges and splits adjacent cells from both toolbars and persists their text @nightly @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(155_000);
  page.setDefaultTimeout(17_000);
  const sql = db();
  const documentId = governanceEntityId(e2eRun, 'native-editor-table-merge');
  const collab = governanceEntityId(e2eRun, 'native-editor-table-merge-owner');
  const table = {
    type: 'table',
    children: [0, 1].map(row => ({
      type: 'tr',
      children: [0, 1].map(column => ({
        type: 'td',
        children: [{ type: 'p', children: [{ text: `QA merge ${row + 1}.${column + 1}` }] }],
      })),
    })),
  };
  await sql`insert into public.document(id,content) values (${documentId}::uuid,${sql.json([table])})`;
  await sql`insert into public.document_collaborator(id,document_id,user_id,status,visibility)
            values (${collab}::uuid,${documentId}::uuid,${seed.userId}::uuid,'active','private')`;
  const readTable = () => readStoredTable(documentId);
  const first = () => cells(page).filter({ hasText: 'QA merge 1.1' });
  const button = (text: string) =>
    page.getByRole('button', { name: text, exact: true }).filter({ visible: true });
  const split = page
    .getByRole('button', { name: /split cell|unmerge cells|splitCell/i })
    .filter({ visible: true });
  const item = (text: string) =>
    page.getByRole('menuitem', { name: text, exact: true }).filter({ visible: true });
  const pairs = async () => {
    await activate(first().getByText('QA merge 1.1', { exact: true }), isMobile);
    await first()
      .locator('..')
      .evaluate(row => {
        const [left, right] = Array.from(
          row.querySelectorAll(':scope > td[data-slate-node], :scope > th[data-slate-node]')
        );
        const start = left.querySelector('[data-slate-string]')?.firstChild;
        const end = right.querySelector('[data-slate-string], [data-slate-zero-width]')?.firstChild;
        if (!start || !end) throw new Error('Could not select the two adjacent table cells');
        row.ownerDocument.getSelection()!.setBaseAndExtent(start, 0, end, end.textContent!.length);
      });
    await expect(button('Merge cells')).toBeVisible({ timeout: 10_000 });
  };
  const verifyMerge = async () => {
    await expect(first()).toHaveAttribute('colspan', '2');
    await expect(first()).toContainText('QA merge 1.2');
    await expect
      .poll(async () => (await readTable())?.children[0].children.length, { timeout: 25_000 })
      .toBe(1);
  };
  const verifySplit = async () => {
    await expect(cells(page)).toHaveCount(4);
    await expect
      .poll(async () => (await readTable())?.children[0].children.length, { timeout: 25_000 })
      .toBe(2);
    expect(JSON.stringify(await readTable())).toContain('QA merge 1.2');
  };
  const fromMenu = async (label: string) => {
    await activate(button('Table'), isMobile);
    const submenu = item('Cell');
    if (isMobile) await submenu.tap();
    else {
      await submenu.focus();
      await submenu.press('ArrowRight');
    }
    await activate(item(label), isMobile);
  };
  try {
    await gotoReady(page, `/user/${seed.userId}/editor/${documentId}`);
    await expect(first()).toBeVisible({ timeout: 25_000 });
    await pairs();
    await activate(button('Merge cells'), isMobile);
    await verifyMerge();
    await activate(first().getByText('QA merge 1.1', { exact: true }), isMobile);
    await expect.poll(() => page.evaluate(() => getSelection()?.isCollapsed)).toBe(true);
    await expect.soft(split).toBeVisible({ timeout: 3500 });
    if (!(await split.isVisible())) {
      await test.info().attach('merged-cell-before-reload', {
        body: await page.screenshot(),
        contentType: 'image/png',
      });
      await page.reload({ waitUntil: 'domcontentloaded' });
      await expect(first()).toHaveAttribute('colspan', '2', { timeout: 25_000 });
      await activate(first().getByText('QA merge 1.1', { exact: true }), isMobile);
    }
    await activate(split, isMobile);
    await verifySplit();
    await pairs();
    await fromMenu('Merge cells');
    await verifyMerge();
    await activate(first().getByText('QA merge 1.1', { exact: true }), isMobile);
    await fromMenu('Split cell');
    await verifySplit();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(cells(page)).toHaveCount(4, { timeout: 25_000 });
    await expect(page.getByText('QA merge 1.2', { exact: true })).toBeVisible();
  } finally {
    await sql`delete from public.document where id=${documentId}::uuid`;
  }
});

test('styles table cells, selects a row and keeps the rendered borders after reload @nightly @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(215_000);
  page.setDefaultTimeout(17_000);
  const sql = db();
  const documentId = governanceEntityId(e2eRun, 'native-editor-table-styles');
  const collab = governanceEntityId(e2eRun, 'native-editor-table-styles-owner');
  const table = {
    type: 'table',
    children: [0, 1].map(row => ({
      type: 'tr',
      children: [0, 1].map(column => ({
        type: 'td',
        children: [{ type: 'p', children: [{ text: `QA cell ${row + 1}.${column + 1}` }] }],
      })),
    })),
  };
  await sql`insert into public.document(id,content) values (${documentId}::uuid,${sql.json([table])})`;
  await sql`insert into public.document_collaborator(id,document_id,user_id,status,visibility)
            values (${collab}::uuid,${documentId}::uuid,${seed.userId}::uuid,'active','private')`;
  const stored = () => readStoredTable(documentId);
  const corner = () => cells(page).filter({ hasText: 'QA cell 1.1' });
  const placeCaretInCorner = () =>
    activate(corner().getByText('QA cell 1.1', { exact: true }), isMobile);
  const enable = (name: string) =>
    activate(
      page
        .getByRole('button', { name, exact: true })
        .and(page.locator('button:not([aria-pressed])'))
        .filter({ visible: true }),
      isMobile
    );
  const openBorders = async () => {
    await placeCaretInCorner();
    await enable('Borders');
    await expect(
      page.getByRole('menuitemcheckbox', { name: 'Top Border', exact: true })
    ).toBeVisible();
  };
  const chooseBorder = async (label: string) => {
    await openBorders();
    const item = page.getByRole('menuitemcheckbox', { name: label, exact: true });
    const before = JSON.stringify(await stored());
    await activate(item, isMobile);
    await expect(item).toBeHidden();
    await expect
      .poll(async () => JSON.stringify(await stored()), { timeout: 30_000 })
      .not.toBe(before);
  };

  try {
    await gotoReady(page, `/user/${seed.userId}/editor/${documentId}`);
    await expect(corner()).toBeVisible({ timeout: 25_000 });
    const row = page.locator('[data-slate-editor="true"] tbody tr').first();
    const handle = row.getByRole('button', { name: 'Select table row', exact: true });
    if (isMobile) await handle.tap();
    else await handle.press('Enter');
    await expect(row).toHaveAttribute('data-selected', 'true');

    await placeCaretInCorner();
    await enable('Background color');
    const swatch = page
      .getByRole('menu')
      .getByRole('menuitem')
      .filter({ hasNotText: /clear/i })
      .first();
    await expect.soft(swatch).toHaveAccessibleName(/black/i, { timeout: 3500 });
    await activate(swatch, isMobile);
    await expect(swatch).toBeHidden();
    await expect
      .poll(async () => (await stored())?.children[0].children[0].background, { timeout: 20_000 })
      .toBe('#000000');
    await placeCaretInCorner();
    await enable('Background color');
    const clearColor = page.getByRole('menuitem', { name: 'Clear', exact: true });
    await activate(clearColor, isMobile);
    await expect(clearColor).toBeHidden();
    await expect
      .poll(async () => (await stored())?.children[0].children[0].background ?? null, {
        timeout: 20_000,
      })
      .toBe(null);

    for (const label of [
      'Top Border',
      'Right Border',
      'Bottom Border',
      'Left Border',
      'Outside Borders',
      'No Border',
    ]) {
      await chooseBorder(label);
    }
    const final = await stored();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(corner()).toBeVisible({ timeout: 25_000 });
    expect(await stored()).toEqual(final);
    await openBorders();
    await expect(
      page.getByRole('menuitemcheckbox', { name: 'No Border', exact: true })
    ).toHaveAttribute('aria-checked', 'true');
  } finally {
    await sql`delete from public.document where id=${documentId}::uuid`;
  }
});
