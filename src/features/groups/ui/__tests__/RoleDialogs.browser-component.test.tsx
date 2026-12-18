import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '@/styles.css';
import { translate as t } from '@/features/shared/hooks/use-translation';
import { TypeaheadCombobox } from '@/features/shared/ui/typeahead';
import { AssignHolderDialog } from '../AssignHolderDialog';
import { ChangeRoleDialog } from '../ChangeRoleDialog';

const members = vi.hoisted(() =>
  Array.from({ length: 24 }, (_, index) => ({
    user: { id: `user-${index + 1}`, first_name: `Member ${index + 1}` },
  }))
);
vi.mock('@/zero/groups/useGroupState', () => ({ useGroupActiveMembers: () => ({ members }) }));

const roles = [{ id: 'moderator', name: 'Moderator' }];
const emptyRoles: typeof roles = [];
const sizes = [
  { width: 970, height: 300, keyboard: true },
  { width: 600, height: 340, keyboard: false },
  { width: 375, height: 600, keyboard: true },
];

afterEach(cleanup);

function expectReachable(...elements: HTMLElement[]) {
  for (const element of elements) {
    const { left, right, top, bottom } = element.getBoundingClientRect();
    expect(left).toBeGreaterThanOrEqual(0);
    expect(top).toBeGreaterThanOrEqual(0);
    expect(right).toBeLessThanOrEqual(window.innerWidth);
    expect(bottom).toBeLessThanOrEqual(window.innerHeight);
    expect(
      element.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2))
    ).toBe(true);
  }
}

function AddRoleToMember() {
  const [memberId, setMemberId] = useState<string>();
  return (
    <ChangeRoleDialog
      isOpen
      onOpenChange={vi.fn()}
      onConfirm={vi.fn()}
      memberName={members.find(({ user }) => user.id === memberId)?.user.first_name ?? ''}
      currentRoles={emptyRoles}
      roles={roles}
      initialRoleId="moderator"
      memberSelection={{
        selectedMemberId: memberId,
        picker: (
          <TypeaheadCombobox
            items={members.map(({ user }) => ({
              id: user.id,
              label: user.first_name,
              entityType: 'user',
            }))}
            inputAttributes={{ 'aria-label': 'Member search' }}
            value={memberId}
            onChange={item => setMemberId(item?.id)}
            showAllOnFocus
            showAllResults
          />
        ),
      }}
    />
  );
}

it.each(sizes)(
  'keeps Manage roles usable at $width × $height',
  async ({ width, height, keyboard }) => {
    await page.viewport(width, height);
    render(<AddRoleToMember />);
    const title = screen.getByRole('heading', {
      name: t('generated.inline.0077_manage_roles_5f9b8531'),
    });
    const input = screen.getByRole('textbox', { name: 'Member search' });
    const cancel = screen.getByRole('button', { name: t('common.actions.cancel') });
    await waitFor(() => {
      expect(document.activeElement).toBe(title);
      expectReachable(title, input, cancel);
    });
    expect(screen.queryByText('Member 1', { exact: true })).toBeNull();

    await page.getByRole('textbox', { name: 'Member search' }).click();
    const last = document.querySelector<HTMLElement>('[data-typeahead-result="Member 24"]')!;
    if (keyboard) {
      for (let index = 1; index < members.length; index++)
        fireEvent.keyDown(input, { key: 'ArrowDown' });
      await waitFor(() => expectReachable(last, cancel));
      await userEvent.keyboard('{Enter}');
    } else {
      await page.getByText('Member 24', { exact: true }).click();
    }
    const moderator = await screen.findByRole('checkbox', { name: 'Moderator' });
    expect(moderator.getAttribute('aria-checked')).toBe('true');
    expect(
      screen.getByRole('dialog').querySelector('[data-slot="dialog-description"]')?.textContent
    ).toContain('Member 24');
    expectReachable(
      cancel,
      screen.getByRole('button', { name: t('generated.inline.0081_save_roles_61bdd2b8') })
    );
  }
);

it.each(sizes)(
  'keeps Assign Incumbent usable at $width × $height',
  async ({ width, height, keyboard }) => {
    await page.viewport(width, height);
    const onAssign = vi.fn(async () => true);
    render(
      <AssignHolderDialog
        open
        groupId="group"
        role={{ id: 'role', title: 'Moderator', assignment_mode: 'assigned' }}
        onOpenChange={vi.fn()}
        onAssign={onAssign}
      />
    );
    const dialog = screen.getByRole('dialog');
    const trigger = dialog.querySelector<HTMLElement>(
      '[data-action-id="groups.roles.holder.open-member-picker"]'
    )!;
    const submit = screen.getByRole('button', {
      name: t('generated.inline.0091_assign_holder_2a88e099'),
    });
    const cancel = screen.getByRole('button', { name: t('generated.inline.0089_cancel_77dfd213') });
    await waitFor(() => expectReachable(screen.getByRole('heading'), trigger, cancel, submit));

    await page.getByRole('combobox', { name: /Select Member/i }).click();
    const last = await screen.findByRole('option', { name: /Member 24/i });
    if (keyboard) {
      const search = screen.getByPlaceholderText(
        t('generated.inline.0652_search_members_c698311c')
      );
      for (let index = 1; index < members.length; index++)
        fireEvent.keyDown(search, { key: 'ArrowDown' });
      await waitFor(() => expectReachable(last));
      await userEvent.keyboard('{Enter}');
      submit.focus();
      await userEvent.keyboard('{Enter}');
    } else {
      await page.getByRole('option', { name: /Member 24/i }).click();
      await page
        .getByRole('button', { name: t('generated.inline.0091_assign_holder_2a88e099') })
        .click();
    }
    expect(onAssign).toHaveBeenCalledExactlyOnceWith('user-24', 'appointed');
  }
);
