/* @vitest-environment jsdom */

import { act, cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { NotificationItem } from '@/features/notifications/ui/NotificationItem';
import type { Notification } from '@/features/notifications/types/notification.types';
import { RoleDetailsTable } from '@/features/groups/ui/RoleDetailsTable';
import { RolesPermissionsTable } from '@/features/groups/ui/RolesPermissionsTable';
import { useLanguageStore } from '@/features/shared/global-state/language.store';
import { DEFAULT_GROUP_ROLES } from '@/zero/rbac/constants';

function setLanguage(language: 'en' | 'de') {
  act(() => useLanguageStore.getState().setLanguage(language));
}

afterEach(() => {
  cleanup();
  setLanguage('en');
});

describe('system copy during a language change', () => {
  it('updates a stored group invitation on the mounted notification card', () => {
    const notification = {
      id: 'legacy-invitation',
      type: 'membership_invite',
      title: 'Group Invitation',
      message: "You've been invited to join SPD Rosbach-Rodheim",
      is_read: false,
      created_at: Date.now(),
    } as Notification;

    render(<NotificationItem notification={notification} onNotificationClick={vi.fn()} />);
    expect(screen.getByText(notification.message!)).toBeTruthy();

    setLanguage('de');
    expect(screen.getByText('Gruppeneinladung')).toBeTruthy();
    expect(screen.getByText('du wurdest eingeladen, SPD Rosbach-Rodheim beizutreten')).toBeTruthy();

    setLanguage('en');
    expect(screen.getByText(notification.message!)).toBeTruthy();
  });

  it('updates role labels, visibility and action rights without translating custom role copy', () => {
    const roles = [
      ...DEFAULT_GROUP_ROLES.map(role => ({
        id: role.name,
        name: role.name,
        description: role.description,
        visibility: role.name === 'Member' ? 'private' : 'public',
      })),
      {
        id: 'custom',
        name: 'Member',
        description: 'Custom role description',
        visibility: 'public',
      },
    ];

    render(
      <>
        <section aria-label="Role details test">
          <RoleDetailsTable roles={roles} onEdit={vi.fn()} onDelete={vi.fn()} />
        </section>
        <RolesPermissionsTable roles={roles} onTogglePermission={vi.fn()} />
      </>
    );
    expect(screen.getByText('Manage Members')).toBeTruthy();

    setLanguage('de');
    const details = within(screen.getByRole('region', { name: 'Role details test' }));
    expect(details.getByText('Mitglied')).toBeTruthy();
    expect(details.getByText('Administrator')).toBeTruthy();
    expect(screen.getByText('Privat')).toBeTruthy();
    expect(screen.getAllByText('Öffentlich')).toHaveLength(3);
    expect(screen.getByText('Standardzugang für Mitglieder')).toBeTruthy();
    expect(details.getByText('Member')).toBeTruthy();
    expect(screen.getByText('Custom role description')).toBeTruthy();
    expect(screen.getByText('Mitglieder verwalten')).toBeTruthy();
  });
});
