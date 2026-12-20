/* @vitest-environment jsdom */

import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PropsWithChildren } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { GroupEventCohostManagement } from '../GroupEventCohostManagement';

const { model, respond, remove, loadPreviews, auth } = vi.hoisted(() => ({
  model: { rows: [] as { id: string; event_id: string; status: 'accepted' | 'pending' }[] },
  respond: vi.fn(),
  remove: vi.fn(),
  loadPreviews: vi.fn(),
  auth: {
    loading: false,
    session: null as { access_token: string; user: { id: string } } | null,
  },
}));

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, params }: PropsWithChildren<{ to: string; params: { id: string } }>) => (
    <a href={to.replace('$id', params.id)}>{children}</a>
  ),
}));
vi.mock('@/features/shared/hooks/use-translation', () => ({
  translate: (key: string) => key,
  useTranslation: () => ({
    language: 'en',
    t: (key: string, values?: { count: number }) => (values ? `${key} (${values.count})` : key),
  }),
}));
vi.mock('@/zero/events/useEventCohostState', () => ({
  useGroupEventCohostsForManagement: () => ({ cohosts: model.rows, isLoading: false }),
}));
vi.mock('@/zero/events/useEventCohostActions', () => ({
  useEventCohostActions: () => ({ respond, remove }),
}));
vi.mock('@/providers/auth-provider', () => ({ useAuth: () => auth }));
vi.mock('@/server/event-cohost-invitation-previews', () => ({
  eventCohostInvitationPreviewsFn: loadPreviews,
}));

const keys = 'features.events.cohosts';
const previews = [
  {
    id: 'existing',
    title: 'Confirmed event',
    primaryGroupName: 'Existing host',
    startDate: null,
    imageUrl: null,
  },
  {
    id: 'first',
    title: 'First invitation',
    primaryGroupName: 'Community',
    startDate: Date.UTC(2026, 11, 17),
    imageUrl: null,
  },
  {
    id: 'second',
    title: 'Second invitation',
    primaryGroupName: 'Volunteers',
    startDate: null,
    imageUrl: null,
  },
];

beforeEach(() => {
  model.rows = [
    { id: 'existing', event_id: 'event-existing', status: 'accepted' },
    { id: 'first', event_id: 'event-first', status: 'pending' },
    { id: 'second', event_id: 'event-second', status: 'pending' },
  ];
  auth.loading = false;
  auth.session = { access_token: 'group-manager-session', user: { id: 'manager' } };
  respond.mockReset().mockImplementation(async (id, decision) => {
    model.rows =
      decision === 'accept'
        ? model.rows.map(row => (row.id === id ? { ...row, status: 'accepted' } : row))
        : model.rows.filter(row => row.id !== id);
    return true;
  });
  remove.mockReset().mockImplementation(async id => {
    model.rows = model.rows.filter(row => row.id !== id);
    return true;
  });
  loadPreviews
    .mockReset()
    .mockImplementation(async request =>
      request.headers?.Authorization === 'Bearer group-manager-session' ? previews : []
    );
});

it('moves an accepted invitation to Co-hosted, handles declines and ends co-hosting', async () => {
  const firstView = render(<GroupEventCohostManagement groupId="group" />);

  await screen.findByText('First invitation');
  firstView.unmount();
  render(<GroupEventCohostManagement groupId="group" />);
  await screen.findByText('First invitation');
  expect(loadPreviews).toHaveBeenNthCalledWith(2, {
    data: { groupId: 'group' },
    headers: { Authorization: 'Bearer group-manager-session' },
  });
  const coHosted = within(screen.getByRole('region', { name: `${keys}.coHostedTable` }));
  const invitations = within(screen.getByRole('region', { name: `${keys}.invitationsTable` }));
  const first = invitations.getByRole('row', { name: /First invitation/ });
  expect(within(first).getByText('Community')).toBeTruthy();
  expect(within(first).getByText(/2026/)).toBeTruthy();
  expect(coHosted.getByText('Confirmed event')).toBeTruthy();

  fireEvent.click(within(first).getByRole('button', { name: `${keys}.accept` }));
  await coHosted.findByText('First invitation');
  expect(invitations.queryByText('First invitation')).toBeNull();
  fireEvent.click(invitations.getByRole('button', { name: `${keys}.decline` }));
  await invitations.findByText(`${keys}.invitationsEmpty`);
  expect(respond.mock.calls).toEqual([
    ['first', 'accept'],
    ['second', 'decline'],
  ]);

  const accepted = await coHosted.findByRole('row', { name: /First invitation/ });
  fireEvent.click(within(accepted).getByRole('button', { name: `${keys}.remove` }));
  await waitFor(() => expect(coHosted.queryByRole('row', { name: /First invitation/ })).toBeNull());
  expect(remove).toHaveBeenCalledWith('first', 'accepted');
});

it.each([
  ['accept', 'First invitation', respond],
  ['decline', 'First invitation', respond],
  ['remove', 'Confirmed event', remove],
] as const)(
  'keeps the original row after an unsuccessful %s action',
  async (action, name, mutate) => {
    let settle: (success: boolean) => void = () => undefined;
    mutate.mockReturnValueOnce(new Promise<boolean>(resolve => (settle = resolve)));
    render(<GroupEventCohostManagement groupId="group" />);

    const rowName = new RegExp(name);
    await screen.findByRole('row', { name: rowName });
    const button = () =>
      within(screen.getByRole('row', { name: rowName })).getByRole<HTMLButtonElement>('button', {
        name: `${keys}.${action}`,
      });
    expect(button().disabled).toBe(false);
    fireEvent.click(button());
    expect(button().disabled).toBe(true);
    fireEvent.click(button());
    expect(mutate).toHaveBeenCalledOnce();
    settle(false);
    await waitFor(() => expect(button().disabled).toBe(false));
    expect(screen.getByRole('row', { name: rowName })).toBeTruthy();
  }
);

it('links the avatar and title of events in both tables to their event pages', async () => {
  render(<GroupEventCohostManagement groupId="group" />);

  const confirmed = await screen.findByRole('link', { name: 'Confirmed event' });
  const pending = screen.getByRole('link', { name: 'First invitation' });

  expect(confirmed.getAttribute('href')).toBe('/event/event-existing');
  expect(pending.getAttribute('href')).toBe('/event/event-first');
  expect(confirmed.querySelector('[data-slot="avatar-fallback"]')).not.toBeNull();
  expect(pending.querySelector('[data-slot="avatar-fallback"]')).not.toBeNull();
});

it('keeps rows visible with a retry when some invitation details are missing', async () => {
  const user = userEvent.setup();
  loadPreviews.mockResolvedValueOnce([previews[1]]);
  render(<GroupEventCohostManagement groupId="group" />);

  expect(screen.getAllByRole('row')).toHaveLength(5);
  expect((await screen.findByRole('alert')).textContent).toContain(`${keys}.loadError`);
  expect(screen.getAllByText(`${keys}.previewUnavailable`)).toHaveLength(2);
  expect(screen.getAllByRole('link')).toHaveLength(1);
  expect(screen.getAllByRole('button', { name: `${keys}.accept` })).toHaveLength(1);

  const retry = screen.getByRole('button', { name: `${keys}.retry` });
  await user.tab();
  expect(document.activeElement).toBe(retry);
  await user.keyboard('{Enter}');
  await screen.findByText('Second invitation');
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getAllByRole('button', { name: `${keys}.accept` })).toHaveLength(2);
});

it('waits for authentication and discards invitation details after an account switch', async () => {
  auth.loading = true;
  auth.session = null;
  const { rerender } = render(<GroupEventCohostManagement groupId="group" />);

  expect(screen.getAllByText(`${keys}.previewLoading`)).toHaveLength(3);
  expect(loadPreviews).not.toHaveBeenCalled();
  auth.loading = false;
  rerender(<GroupEventCohostManagement groupId="group" />);
  expect(screen.getByRole('alert').textContent).toContain(`${keys}.loadError`);
  expect(loadPreviews).not.toHaveBeenCalled();

  auth.session = { access_token: 'group-manager-session', user: { id: 'manager' } };
  rerender(<GroupEventCohostManagement groupId="group" />);
  await screen.findByText('First invitation');

  auth.session = { access_token: 'different-session', user: { id: 'different-user' } };
  rerender(<GroupEventCohostManagement groupId="group" />);
  expect(screen.queryByText('First invitation')).toBeNull();
  expect((await screen.findByRole('alert')).textContent).toContain(`${keys}.loadError`);
  expect(screen.queryByRole('button', { name: `${keys}.accept` })).toBeNull();
});

it('shows both empty tables without asking for previews when there are no rows', () => {
  model.rows = [];
  render(<GroupEventCohostManagement groupId="group" />);

  expect(screen.getByText(`${keys}.coHostedEmpty`)).toBeTruthy();
  expect(screen.getByText(`${keys}.invitationsEmpty`)).toBeTruthy();
  expect(loadPreviews).not.toHaveBeenCalled();
});
