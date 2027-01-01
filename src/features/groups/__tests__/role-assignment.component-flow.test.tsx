/* @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/features/shared/hooks/use-translation', () => ({
  translate: (key: string, options?: { count: number; roles: string }) => {
    if (key === 'common.actions.cancel') return 'Cancel';
    if (key === 'features.groups.roleDetails.rightsFrom') {
      return `${options?.count} rights from ${options?.roles}`;
    }
    return key;
  },
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock('@/features/shared/ui/ui/dialog', () => ({
  Dialog: ({ children }: { children: ReactNode }) => <div role="dialog">{children}</div>,
  DialogContent: ({ children }: { children: ReactNode }) => <section>{children}</section>,
  DialogDescription: ({ children }: { children: ReactNode }) => <p>{children}</p>,
  DialogFooter: ({ children }: { children: ReactNode }) => <footer>{children}</footer>,
  DialogHeader: ({ children }: { children: ReactNode }) => <header>{children}</header>,
  DialogTitle: ({ children }: { children: ReactNode }) => <h2>{children}</h2>,
}));

import { ChangeRoleDialog } from '../ui/ChangeRoleDialog';

afterEach(cleanup);

const roles = [
  {
    id: 'admin',
    name: 'Admin',
    sort_order: 0,
    action_rights: [{ id: 'manage', resource: 'groups', action: 'manage' }],
  },
  {
    id: 'member',
    name: 'Member',
    sort_order: 1,
    action_rights: [{ id: 'read', resource: 'groups', action: 'read' }],
  },
] as any[];

describe('role assignment component flow', () => {
  it('assigns a selected role through the controller and dialog view', () => {
    const onConfirm = vi.fn();
    render(
      <ChangeRoleDialog
        isOpen
        onOpenChange={vi.fn()}
        memberName="Ada"
        currentRoles={[]}
        roles={roles}
        onConfirm={onConfirm}
      />
    );
    fireEvent.click(screen.getByLabelText('Member'));
    fireEvent.click(screen.getByRole('button', { name: /save_roles/i }));
    expect(onConfirm).toHaveBeenCalledWith(['member']);
  });

  it('updates the effective-rights summary when the selected role changes', () => {
    render(
      <ChangeRoleDialog
        isOpen
        onOpenChange={vi.fn()}
        memberName="Ada"
        currentRoles={[]}
        roles={roles}
        onConfirm={vi.fn()}
      />
    );
    expect(screen.getByText(/0 rights from/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Admin'));
    expect(screen.getByText(/[1-9]\d* rights from/i)).toBeTruthy();
    expect(document.body.textContent).toContain('groups / manage');
    expect(screen.getAllByText('Admin').length).toBeGreaterThan(1);
  });

  it('keeps unsaved role changes while reflecting the latest assigned roles', () => {
    const onConfirm = vi.fn();
    const moderator = { id: 'moderator', name: 'Moderator' };
    const dialog = (currentRoles: typeof roles) => (
      <ChangeRoleDialog
        isOpen
        onOpenChange={vi.fn()}
        onConfirm={onConfirm}
        memberName="Ada"
        currentRoles={currentRoles}
        roles={[...roles, moderator]}
      />
    );

    const view = render(dialog([roles[0]]));
    fireEvent.click(screen.getByLabelText('Member'));
    view.rerender(dialog([{ ...roles[0] }, moderator]));

    expect(screen.getByLabelText('Member').getAttribute('aria-checked')).toBe('true');
    expect(screen.getByLabelText('Moderator').getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: /save_roles/i }));
    expect(onConfirm).toHaveBeenCalledExactlyOnceWith(['admin', 'moderator', 'member']);
  });

  it('loads the chosen member’s roles and includes the initial role once when opened from Roles', () => {
    const onConfirm = vi.fn();
    const onOpenChange = vi.fn();
    const dialog = (member?: { id: string; name: string; currentRoles: typeof roles }) => (
      <ChangeRoleDialog
        isOpen
        onOpenChange={onOpenChange}
        onConfirm={onConfirm}
        memberName={member?.name ?? ''}
        currentRoles={member?.currentRoles ?? []}
        roles={roles}
        initialRoleId="member"
        memberSelection={{
          picker: <input aria-label="Select member" />,
          selectedMemberId: member?.id,
        }}
      />
    );

    const view = render(dialog());
    expect(screen.getByRole('textbox', { name: 'Select member' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /save_roles/i })).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();

    view.rerender(dialog({ id: 'ada', name: 'Ada', currentRoles: [roles[0]] }));
    expect(screen.getByLabelText('Admin').getAttribute('aria-checked')).toBe('true');
    expect(screen.getByLabelText('Member').getAttribute('aria-checked')).toBe('true');
    expect(document.body.textContent).toContain('groups / manage');

    view.rerender(dialog({ id: 'sam', name: 'Sam', currentRoles: [roles[1]] }));
    expect(screen.getByLabelText('Admin').getAttribute('aria-checked')).toBe('false');
    expect(screen.getByLabelText('Member').getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onConfirm).not.toHaveBeenCalled();
    view.rerender(dialog({ id: 'sam', name: 'Sam', currentRoles: [roles[1]] }));
    fireEvent.click(screen.getByRole('button', { name: /save_roles/i }));
    expect(onConfirm).toHaveBeenCalledExactlyOnceWith(['member']);
  });

  it('keeps the sole current admin selected when the dialog is reopened after cancel', () => {
    const onConfirm = vi.fn();
    const onOpenChange = vi.fn();
    const view = render(
      <ChangeRoleDialog
        isOpen
        onOpenChange={onOpenChange}
        memberName="Sole Admin"
        currentRoles={[roles[0]]}
        roles={roles}
        onConfirm={onConfirm}
      />
    );
    expect(screen.getByLabelText('Admin').getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onConfirm).not.toHaveBeenCalled();
    view.rerender(
      <ChangeRoleDialog
        isOpen
        onOpenChange={onOpenChange}
        memberName="Sole Admin"
        currentRoles={[roles[0]]}
        roles={roles}
        onConfirm={onConfirm}
      />
    );
    expect(screen.getByLabelText('Admin').getAttribute('aria-checked')).toBe('true');
  });
});
