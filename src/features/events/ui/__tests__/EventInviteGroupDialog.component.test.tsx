/* @vitest-environment jsdom */

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { EventInviteGroupDialog } from '../EventInviteGroupDialog';

const { inviteGroupMembers, roster } = vi.hoisted(() => ({
  inviteGroupMembers: vi.fn(),
  roster: { groups: [{ id: 'group-1', name: 'Community' }] },
}));

vi.mock('@/zero/events/useEventActions', () => ({
  useEventActions: () => ({ inviteGroupMembers }),
}));
vi.mock('@/features/shared/hooks/use-translation', () => ({
  translate: (key: string, values?: { label?: string }) =>
    values?.label ? `${key} ${values.label}` : key,
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock('@/zero/groups/useGroupState', () => ({
  useGroupsWithMembershipManagement: () => ({
    groups: roster.groups,
    isLoading: false,
  }),
}));

const keys = 'features.events.participants.groupInvitation';

it('keeps the selection for retry and only closes after a successful response', async () => {
  inviteGroupMembers.mockResolvedValueOnce(false);
  let confirm: (success: boolean) => void = () => undefined;
  inviteGroupMembers.mockReturnValueOnce(
    new Promise<boolean>(resolve => {
      confirm = resolve;
    })
  );

  render(<EventInviteGroupDialog eventId="event-1" />);
  fireEvent.click(screen.getByRole('button', { name: `${keys}.title` }));
  const submitButton = screen.getByRole<HTMLButtonElement>('button', { name: `${keys}.submit` });
  expect(submitButton.disabled).toBe(true);
  fireEvent.focus(screen.getByRole('textbox', { name: `${keys}.group` }));
  fireEvent.click(screen.getByRole('button', { name: /Community/ }));
  fireEvent.click(submitButton);

  await waitFor(() => expect(submitButton.disabled).toBe(false));
  expect(screen.getByText('Community')).toBeTruthy();
  fireEvent.click(submitButton);
  expect(submitButton.disabled).toBe(true);
  expect(
    screen.getByRole<HTMLButtonElement>('button', { name: 'common.actions.cancel' }).disabled
  ).toBe(true);
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect(inviteGroupMembers.mock.calls).toEqual([
    [{ event_id: 'event-1', group_id: 'group-1' }],
    [{ event_id: 'event-1', group_id: 'group-1' }],
  ]);

  confirm(true);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});

it('opens and selects a group by keyboard, then clears the selection on cancel', async () => {
  const user = userEvent.setup();
  render(<EventInviteGroupDialog eventId="event-1" />);
  const trigger = screen.getByRole('button', { name: `${keys}.title` });
  trigger.focus();
  await user.keyboard('{Enter}');
  const input = screen.getByRole('textbox', { name: `${keys}.group` });
  expect(document.activeElement).toBe(input);
  await user.keyboard('{ArrowDown}{Enter}');
  expect(screen.getByText('Community')).toBeTruthy();

  screen.getByRole('button', { name: 'common.actions.cancel' }).focus();
  await user.keyboard('{Enter}');
  await waitFor(() => expect(document.activeElement).toBe(trigger));
  await user.keyboard('{Enter}');
  expect(screen.getByRole<HTMLButtonElement>('button', { name: `${keys}.submit` }).disabled).toBe(
    true
  );
});

it('allows clearing a group after it has become unavailable', () => {
  const { rerender } = render(<EventInviteGroupDialog eventId="event-1" />);
  fireEvent.click(screen.getByRole('button', { name: `${keys}.title` }));
  fireEvent.focus(screen.getByRole('textbox', { name: `${keys}.group` }));
  fireEvent.click(screen.getByRole('button', { name: /Community/ }));
  const groups = roster.groups;
  try {
    roster.groups = [];
    rerender(<EventInviteGroupDialog eventId="event-1" />);
    expect(screen.getByText('Community')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /remove.*Community/i }));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: `${keys}.submit` }).disabled).toBe(
      true
    );
  } finally {
    roster.groups = groups;
  }
});
