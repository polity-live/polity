/* @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MemberRightsDialog } from '../MemberRightsDialog';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: string | { defaultValue?: string }) =>
      (typeof fallback === 'string' ? fallback : fallback?.defaultValue) ?? key,
  }),
}));

vi.mock('@/features/shared/hooks/use-translation', () => ({
  translate: (key: string) => key,
}));

afterEach(cleanup);

describe('MemberRightsDialog actions', () => {
  it('returns keyboard focus to the opener when the controlled dialog closes', async () => {
    function MembershipActions() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            View access rights
          </button>
          <MemberRightsDialog
            isOpen={open}
            onOpenChange={setOpen}
            membership={{
              id: 'membership-1',
              user: { id: 'user-1', first_name: 'Ada', last_name: 'Lovelace' },
              roles: [],
            }}
            onNavigateToUser={() => undefined}
          />
        </>
      );
    }

    render(<MembershipActions />);
    const opener = screen.getByRole('button', { name: 'View access rights' });
    opener.focus();
    fireEvent.click(opener);
    await screen.findByRole('dialog');
    const close = document.querySelector<HTMLElement>(
      '[data-action-id="groups.member-rights.close.dialog"]'
    )!;
    close.focus();
    fireEvent.click(close);
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it('opens the profile and closes through stable dialog actions', () => {
    const onNavigateToUser = vi.fn();
    const onOpenChange = vi.fn();
    render(
      <MemberRightsDialog
        isOpen
        onOpenChange={onOpenChange}
        membership={{
          id: 'membership-1',
          user: { id: 'user-1', first_name: 'Ada', last_name: 'Lovelace' },
          roles: [],
        }}
        onNavigateToUser={onNavigateToUser}
      />
    );

    const profile = document.querySelector<HTMLElement>(
      '[data-action-id="groups.member-rights.open.profile"]'
    )!;
    profile.focus();
    expect(document.activeElement).toBe(profile);
    fireEvent.click(profile);
    fireEvent.click(
      document.querySelector('[data-action-id="groups.member-rights.close.dialog"]')!
    );
    expect(onNavigateToUser).toHaveBeenCalledWith('user-1');
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
