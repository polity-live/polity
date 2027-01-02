import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '@/styles.css';
import { RoleDetailsTable } from '../RoleDetailsTable';
import { RolesPermissionsTable } from '../RolesPermissionsTable';

const roles = ['Gäste', 'Protokollführung', 'Versammlungsleitung'].map((name, index) => ({
  id: String(index),
  name,
  assignment_mode: 'assigned',
  visibility: 'public',
}));

it.each(['group', 'event'] as const)(
  'keeps %s role details and actions visible on a phone',
  async scope => {
    await page.viewport(320, 740);
    const edit = vi.fn();
    const { container } = render(
      <div className="px-4">
        <RoleDetailsTable
          scope={scope}
          roles={roles}
          onEdit={edit}
          onDelete={vi.fn()}
          onAssignHolder={vi.fn()}
          onViewHistory={vi.fn()}
        />
      </div>
    );
    for (const width of [320, 667, 820]) {
      await page.viewport(width, 740);
      const table = container.querySelector('table')!;
      expect(table.parentElement!.scrollWidth).toBeLessThanOrEqual(
        table.parentElement!.clientWidth
      );
      const row = table.rows[1]!;
      expect(row.cells[1]!.getBoundingClientRect().top).toBeGreaterThanOrEqual(
        row.cells[0]!.getBoundingClientRect().bottom
      );
      for (const button of row.querySelectorAll('button')) {
        expect(button.offsetWidth).toBeGreaterThanOrEqual(44);
        expect(button.offsetHeight).toBeGreaterThanOrEqual(44);
      }
    }
    const button = screen.getAllByRole('button', { name: 'Edit' })[0]!;
    button.focus();
    await userEvent.keyboard('{Enter}');
    expect(edit).toHaveBeenCalledWith(roles[0]);
  }
);

it('keeps permission labels pinned when using the keyboard to compare roles', async () => {
  await page.viewport(320, 740);
  const toggle = vi.fn();
  render(
    <RolesPermissionsTable
      roles={roles}
      onTogglePermission={toggle}
      actionRights={[{ resource: 'groups', action: 'view', label: 'Details anzeigen' }]}
    />
  );
  const viewport = screen.getByRole('table').parentElement!;
  await expect.poll(() => viewport.tabIndex).toBe(0);
  const label = screen.getByText('Details anzeigen');
  const checkbox = screen.getByRole('checkbox', { name: 'Details anzeigen – Versammlungsleitung' });
  viewport.focus();
  await userEvent.keyboard('{ArrowRight}');
  await expect.poll(() => viewport.scrollLeft).toBeGreaterThan(0);
  await userEvent.keyboard('{Tab}{Tab}{Tab}');
  expect(document.activeElement).toBe(checkbox);
  expect(label.getBoundingClientRect().left).toBeCloseTo(viewport.getBoundingClientRect().left, 0);
  const box = checkbox.getBoundingClientRect();
  expect(box.left).toBeGreaterThan(label.getBoundingClientRect().right);
  expect(box.right).toBeLessThan(viewport.getBoundingClientRect().right);
  expect(checkbox.contains(document.elementFromPoint(box.left - 10, box.top + 8))).toBe(true);
  expect(toggle).not.toHaveBeenCalled();
  await userEvent.keyboard(' ');
  expect(toggle).toHaveBeenCalledWith('2', 'groups', 'view', false);
});
