/* @vitest-environment jsdom */

import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { EventCohostSettings } from '../EventCohostSettings';

const { cohosts, groups, invite, remove, canCreate } = vi.hoisted(() => ({
  cohosts: [
    {
      id: 'pending',
      group_id: 'pending-group',
      status: 'pending',
      group: { name: 'Pending Group' },
    },
    {
      id: 'accepted',
      group_id: 'accepted-group',
      status: 'accepted',
      group: { name: 'Accepted Group' },
    },
  ],
  groups: [
    { id: 'primary-group', name: 'Lead Group' },
    { id: 'pending-group', name: 'Pending Group' },
    { id: 'accepted-group', name: 'Accepted Group' },
    { id: 'community', name: 'Community' },
    { id: 'volunteers', name: 'Volunteers' },
  ],
  invite: vi.fn(),
  remove: vi.fn(),
  canCreate: vi.fn(),
}));

vi.mock('@/features/shared/hooks/use-translation', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  translate: (key: string, values?: { label?: string }) => `${key} ${values?.label ?? ''}`,
}));
vi.mock('@/zero/events/useEventCohostState', () => ({
  useEventCohostsForManagement: () => ({ cohosts, isLoading: false }),
  useCohostGroupOptions: () => ({ primaryGroup: groups[0], groups, isLoading: false }),
}));
vi.mock('@/zero/events/useEventCohostActions', () => ({
  useEventCohostActions: () => ({ invite, remove }),
}));
vi.mock('@/zero/rbac', () => ({ usePermissions: () => ({ canCreate }) }));

beforeEach(() => {
  invite.mockReset();
  remove.mockReset().mockResolvedValue(true);
  canCreate.mockReset().mockReturnValue(true);
});

it('filters existing host groups and keeps the selected groups until the batch succeeds', async () => {
  const user = userEvent.setup();
  let settle: (success: boolean) => void = () => undefined;
  invite
    .mockReturnValueOnce(new Promise<boolean>(resolve => (settle = resolve)))
    .mockResolvedValueOnce(true);
  render(<EventCohostSettings eventId="event" primaryGroupId="primary-group" cancelled={false} />);

  const search = screen.getByRole('textbox', { name: 'features.events.cohosts.selectGroups' });
  const send = screen.getByRole<HTMLButtonElement>('button', {
    name: 'features.events.cohosts.invite',
  });
  expect(send.disabled).toBe(true);
  for (const name of ['Lead Group', 'Pending Group', 'Accepted Group']) {
    fireEvent.focus(search);
    fireEvent.change(search, { target: { value: name } });
    expect(screen.queryByRole('button', { name: new RegExp(name) })).toBeNull();
  }
  expect(fireEvent.keyDown(search, { key: 'Enter' })).toBe(false);

  for (const name of ['Community', 'Volunteers']) {
    fireEvent.focus(search);
    fireEvent.change(search, { target: { value: name } });
    const option = screen.getByRole('button', { name: new RegExp(name) });
    option.focus();
    expect(document.activeElement).toBe(option);
    await user.keyboard('{Enter}');
  }
  fireEvent.click(send);
  expect(send.disabled).toBe(true);
  expect((search as HTMLInputElement).disabled).toBe(true);
  settle(false);
  await waitFor(() => expect(send.disabled).toBe(false));
  expect(screen.getByRole('button', { name: /remove.*Community/i })).toBeTruthy();
  expect(screen.getByRole('button', { name: /remove.*Volunteers/i })).toBeTruthy();

  fireEvent.click(send);
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: /remove.*Community/i })).toBeNull()
  );
  expect(send.disabled).toBe(true);
  expect(invite.mock.calls).toEqual([
    ['event', ['community', 'volunteers']],
    ['event', ['community', 'volunteers']],
  ]);
});

it('uses the group selection cards for saved cohosts with their own actions', async () => {
  render(<EventCohostSettings eventId="event" primaryGroupId="primary-group" cancelled={false} />);

  const search = screen.getByRole('textbox', { name: 'features.events.cohosts.selectGroups' });
  fireEvent.focus(search);
  fireEvent.change(search, { target: { value: 'Community' } });
  fireEvent.click(screen.getByRole('button', { name: /Community/ }));
  const selected = screen.getByText('Community').closest('[data-slot="typeahead-selected"]');
  const pending = screen
    .getByText('Pending Group')
    .closest<HTMLElement>('[data-slot="typeahead-selected"]');
  const accepted = screen
    .getByText('Accepted Group')
    .closest<HTMLElement>('[data-slot="typeahead-selected"]');
  if (!selected || !pending || !accepted)
    throw new Error('Expected cards for selected and saved cohosts');
  expect(selected.compareDocumentPosition(pending) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(pending.querySelector('[data-slot="typeahead-entity-badge"]')).not.toBeNull();
  expect(within(pending).getByText('features.events.cohosts.pending')).toBeTruthy();
  expect(within(accepted).getByText('features.events.cohosts.accepted')).toBeTruthy();

  fireEvent.click(
    within(pending).getByRole('button', { name: 'features.events.cohosts.withdraw' })
  );
  const end = within(accepted).getByRole<HTMLButtonElement>('button', {
    name: 'features.events.cohosts.remove',
  });
  await waitFor(() => expect(end.disabled).toBe(false));
  fireEvent.click(end);
  await waitFor(() => expect(end.disabled).toBe(false));
  expect(remove.mock.calls).toEqual([
    ['pending', 'pending'],
    ['accepted', 'accepted'],
  ]);
});

it('keeps the existing co-host after an unsuccessful removal', async () => {
  let settle: (success: boolean) => void = () => undefined;
  remove.mockReturnValueOnce(new Promise<boolean>(resolve => (settle = resolve)));
  render(<EventCohostSettings eventId="event" primaryGroupId="primary-group" cancelled={false} />);

  const button = screen.getByRole<HTMLButtonElement>('button', {
    name: 'features.events.cohosts.remove',
  });
  fireEvent.click(button);
  expect(button.disabled).toBe(true);
  fireEvent.click(button);
  expect(remove).toHaveBeenCalledOnce();
  settle(false);
  await waitFor(() => expect(button.disabled).toBe(false));
  expect(screen.getByText('Accepted Group')).toBeTruthy();
});

it('withholds the invitation controls without permission to create events', () => {
  canCreate.mockReturnValue(false);
  render(<EventCohostSettings eventId="event" primaryGroupId="primary-group" cancelled={false} />);
  expect(
    screen.queryByRole('textbox', { name: 'features.events.cohosts.selectGroups' })
  ).toBeNull();
  expect(screen.queryByRole('button', { name: 'features.events.cohosts.invite' })).toBeNull();
  expect(screen.getByText('Accepted Group')).toBeTruthy();
});
