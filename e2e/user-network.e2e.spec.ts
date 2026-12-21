import type { Locator, Page } from '@playwright/test';
import { db } from './fixtures/db';
import { gotoReady } from './fixtures/domains/groups';
import { waitForAppReady } from './fixtures/readiness';
import { deterministicE2EUuid } from './fixtures/run';
import { expect, test } from './fixtures/test';

const action = (scope: Page | Locator, id: string) => scope.locator(`[data-action-id="${id}"]`);

async function moveNode(page: Page, node: Locator, isMobile: boolean) {
  await node.scrollIntoViewIfNeeded();
  await expect
    .poll(() =>
      node.evaluate(element => {
        const { x, y, width, height } = element.getBoundingClientRect();
        return element.contains(document.elementFromPoint(x + width / 2, y + height / 2));
      })
    )
    .toBe(true);
  const box = await node.boundingBox();
  if (!box) throw new Error('The group node has no visible bounds.');
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  if (!isMobile) {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 24, y - 28, { steps: 6 });
    await page.mouse.up();
    return;
  }

  const touch = await page.context().newCDPSession(page);
  try {
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let step = 1; step <= 6; step += 1) {
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: x - step * 7, y: y - step * 5 }],
      });
    }
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } finally {
    await touch.detach();
  }
}

test('opens profile relationships, keeps a saved layout, and refreshes group names in place @nightly @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(300_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const sql = db();
  const hierarchy = [seed.groupId, seed.linkedGroupId, seed.hierarchicalGroupId];
  await sql`
    delete from public.group_membership where user_id=${seed.userId}::uuid
      and group_id in (${hierarchy[1]}::uuid, ${hierarchy[2]}::uuid);
    update public."group" set group_type='hierarchical', has_hierarchy_children=true
      where id in (${hierarchy[0]}::uuid, ${hierarchy[1]}::uuid);
  `;
  for (const [index, [parent, child]] of [
    [hierarchy[0], hierarchy[1]],
    [hierarchy[1], hierarchy[2]],
  ].entries()) {
    const connection = deterministicE2EUuid(`${e2eRun.prefix}:user-network:${index}`);
    const grant = deterministicE2EUuid(`${e2eRun.prefix}:user-network-grant:${index}`);
    e2eRun.registerEntityId(connection);
    e2eRun.registerEntityId(grant);
    await sql`
      insert into public.group_connection (
        id, group_a_id, group_b_id, connection_type, connection_kind, parent_group_id,
        child_group_id, from_group_id, to_group_id, status, created_by_id
      ) values (
        ${connection}::uuid, least(${parent}::uuid, ${child}::uuid),
        greatest(${parent}::uuid, ${child}::uuid), 'hierarchy', 'hierarchy',
        ${parent}::uuid, ${child}::uuid, ${parent}::uuid, ${child}::uuid, 'active', ${seed.userId}::uuid
      );
      insert into public.group_right_grant (
        id, connection_id, right_key, holder_group_id, scope_group_id, status, initiator_group_id
      ) values (
        ${grant}::uuid, ${connection}::uuid, 'informationRight', ${child}::uuid, ${parent}::uuid,
        'active', ${parent}::uuid
      );
    `;
  }

  const profilePath = `/user/${seed.userId}`;
  const networkPath = `${profilePath}/network`;
  const node = (id: string) => page.locator(`.react-flow__node[data-id="${id}"]`);
  const profileNode = node(seed.userId);
  const baseNode = node(hierarchy[0]);
  const linkedNode = node(hierarchy[1]);
  const distantNode = node(hierarchy[2]);
  const panel = action(page, 'network.control.panel.toggle');
  const save = action(page, 'network.user-layout.save');
  const reset = action(page, 'network.user-layout.reset');
  const position = () =>
    baseNode.evaluate(element => {
      const { m41: x, m42: y } = new DOMMatrixReadOnly(getComputedStyle(element).transform);
      return { x, y };
    });
  const storedPosition = async () => {
    const [row] = await sql<{ position: { x: number; y: number } | null }[]>`
      select group_network_layouts -> ${`user:${seed.userId}`}::text -> 'node_positions' -> ${hierarchy[0]}::text as position
      from public.user_preference where user_id=${seed.userId}::uuid
    `;
    return row?.position ?? null;
  };
  const openPanel = async () => {
    if ((await panel.getAttribute('aria-expanded')) === 'false') await panel.click();
  };

  await gotoReady(page, profilePath);
  await page.getByRole('link', { name: 'Network', exact: true }).click();
  await expect(page).toHaveURL(url => url.pathname === networkPath);
  await expect(distantNode).toBeVisible({ timeout: 35_000 });
  await expect(baseNode).toContainText(seed.groupName);
  await expect(linkedNode).toContainText(seed.linkedGroupName);
  const miniMap = page.locator('.react-flow__minimap');
  if (isMobile) await expect(miniMap).toBeHidden();
  else await expect(miniMap).toBeVisible();

  await openPanel();
  const directFilter = page.getByRole('button', { name: 'Direct', exact: true });
  await directFilter.click();
  await expect(baseNode).toBeVisible();
  await expect(linkedNode).toBeVisible();
  await expect(distantNode).toHaveCount(0);
  await directFilter.locator('..').getByRole('button', { name: 'All', exact: true }).click();
  await expect(distantNode).toBeVisible();
  await panel.click();

  if (isMobile) await profileNode.tap();
  else await profileNode.click();
  await action(page.getByRole('dialog'), 'network.entity-dialog.user.open').click();
  await expect(page).toHaveURL(url => url.pathname === profilePath);
  await gotoReady(page, networkPath);
  await expect(baseNode).toBeVisible({ timeout: 35_000 });
  const initialPosition = await position();
  await moveNode(page, baseNode, isMobile);
  await expect.poll(position).not.toEqual(initialPosition);
  const movedPosition = await position();
  await openPanel();
  await save.click();
  await expect.poll(storedPosition, { timeout: 30_000 }).not.toBeNull();
  const savedPosition = (await storedPosition())!;
  expect(savedPosition.x).toBeCloseTo(movedPosition.x, 0);
  expect(savedPosition.y).toBeCloseTo(movedPosition.y, 0);
  const distanceFromSavedPosition = async () => {
    const current = await position();
    return Math.hypot(current.x - savedPosition.x, current.y - savedPosition.y);
  };
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  await expect(baseNode).toBeVisible({ timeout: 35_000 });
  await expect.poll(distanceFromSavedPosition).toBeLessThan(0.1);

  const updatedBase = 'Updated membership group';
  const updatedChild = 'Updated related group';
  await sql`
    update public."group" set name=${updatedBase}, updated_at=now() where id=${hierarchy[0]}::uuid;
    update public."group" set name=${updatedChild}, updated_at=now() where id=${hierarchy[1]}::uuid;
  `;
  await expect.soft(baseNode).toContainText(updatedBase, { timeout: 10_000 });
  await expect.soft(linkedNode).toContainText(updatedChild, { timeout: 10_000 });
  await expect.poll(distanceFromSavedPosition).toBeLessThan(0.1);

  await openPanel();
  await reset.click();
  await expect.poll(storedPosition, { timeout: 30_000 }).toBeNull();
  await expect.poll(position).toEqual(initialPosition);
  await panel.click();
  if (isMobile) await linkedNode.tap();
  else await linkedNode.click();
  const groupDialog = page.getByRole('dialog');
  await expect.soft(groupDialog).toContainText(updatedChild);
  await action(groupDialog, 'network.entity-dialog.group.open').click();
  await expect(page).toHaveURL(url => url.pathname === `/group/${hierarchy[1]}`);
  await expect(page.getByRole('heading', { name: updatedChild, exact: true })).toBeVisible();
});
