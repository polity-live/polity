import { db } from './fixtures/db';
import { gotoReady } from './fixtures/domains/groups';
import { waitForAppReady } from './fixtures/readiness';
import { expect, test } from './fixtures/test';

test('creates a group role, grants and revokes a right, and removes the renamed role @pr', async ({
  e2eRun,
  page,
  seed,
}) => {
  test.setTimeout(180_000);
  const title = 'Board reader ' + e2eRun.prefix;
  const renamedTitle = 'Board reviewer ' + e2eRun.prefix;
  const sql = db();
  const storedRole = async () => {
    const [row] = await sql<{ id: string; name: string }[]>`
      select id, name from public.role
      where group_id = ${seed.groupId}::uuid and name in (${title}, ${renamedTitle})
    `;
    return row;
  };

  try {
    await gotoReady(page, `/group/${seed.groupId}/memberships?tab=roles`);
    await page
      .locator('[data-action-id="groups.members.roles.open-create-from-definitions"]')
      .click();
    let dialog = page.getByRole('dialog');
    await dialog.locator('#role-name').fill(title);
    await dialog.locator('[data-action-id="groups.members.roles.create-submit"]').click();
    await expect.poll(storedRole, { timeout: 30_000 }).toMatchObject({ name: title });

    const role = await storedRole();
    if (!role) throw new Error('The group role was not saved.');
    const storedRight = async () => {
      const [row] = await sql<{ granted: boolean }[]>`
        select exists (
          select 1 from public.action_right
          where role_id = ${role.id}::uuid and resource = 'groupDocuments' and action = 'view'
        ) as granted
      `;
      return row.granted;
    };

    const roleRow = page.getByRole('row').filter({ has: page.getByText(title, { exact: true }) });
    await roleRow.locator('[data-action-id="groups.roles.edit.definition"]').click();
    dialog = page.getByRole('dialog');
    await dialog.locator('#role-name').fill(renamedTitle);
    await dialog.locator('[data-action-id="groups.members.roles.edit-submit"]').click();
    await expect.poll(storedRole).toEqual({ id: role.id, name: renamedTitle });

    async function openViewDocumentsRight() {
      await page.locator('[data-action-id="groups.members.roles.select-action-rights"]').click();
      const rightLabel = page.getByRole('cell', { name: 'View Documents', exact: true });
      const rightsTable = page.getByRole('table').filter({ has: rightLabel });
      const header = rightsTable.getByRole('columnheader').filter({ hasText: renamedTitle });
      const position = await header.evaluate(cell => (cell as HTMLTableCellElement).cellIndex);
      return rightsTable
        .getByRole('row')
        .filter({ has: rightLabel })
        .getByRole('cell')
        .nth(position)
        .getByRole('checkbox');
    }

    expect(await storedRight()).toBe(false);
    const permission = await openViewDocumentsRight();
    await expect(permission).not.toBeChecked();
    await permission.check();
    await expect.poll(storedRight).toBe(true);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(page);
    const persistedPermission = await openViewDocumentsRight();
    await expect(persistedPermission).toBeChecked();
    await persistedPermission.uncheck();
    await expect.poll(storedRight).toBe(false);

    await page.locator('[data-action-id="groups.members.roles.select-definitions"]').click();
    const renamedRow = page
      .getByRole('row')
      .filter({ has: page.getByText(renamedTitle, { exact: true }) });
    await renamedRow.locator('[data-action-id="groups.roles.delete.definition"]').click();
    await expect.poll(storedRole).toBeUndefined();
    await expect(renamedRow).toHaveCount(0);
  } finally {
    const role = await storedRole();
    if (role) e2eRun.registerEntityId(role.id);
  }
});
