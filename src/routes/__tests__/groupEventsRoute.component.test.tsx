/* @vitest-environment jsdom */

import type { AnchorHTMLAttributes, ComponentType, ReactNode } from 'react';
import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

type MockLinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & {
  children?: ReactNode;
  to: string;
  search?: { groupId?: string };
};

const permissions = vi.hoisted(() => ({
  canCreateEvents: true,
  canManageEvents: false,
  canManageGroup: false,
  search: {} as { tab?: 'overview' | 'manage' },
  navigate: vi.fn(),
  date: vi.fn(),
}));

vi.mock('@tanstack/react-router', async () => {
  const React = await import('react');

  return {
    createFileRoute: () => (config: { component: ComponentType }) => ({
      ...config,
      useParams: () => ({ id: 'group-1' }),
      useSearch: () => permissions.search,
      useNavigate: () => permissions.navigate,
    }),
    Link: React.forwardRef<HTMLAnchorElement, MockLinkProps>(
      ({ children, to, search, ...props }, ref) => (
        <a
          ref={ref}
          href={`${to}${search?.groupId ? `?groupId=${search.groupId}` : ''}`}
          {...props}
        >
          {children}
        </a>
      )
    ),
  };
});

vi.mock('@/features/groups/hooks/useGroupEventsPage', () => ({
  useGroupEventsPage: () => {
    const [viewMode, setViewMode] = useState('month');
    return {
      viewMode,
      setViewMode,
      currentViewTitle: 'August 2026',
      goToPrevious: vi.fn(),
      goToNext: vi.fn(),
      goToToday: vi.fn(),
      searchQuery: '',
      setSearchQuery: vi.fn(),
      dateFilter: 'all',
      setDateFilter: permissions.date,
      selectedDate: new Date('2026-08-02T00:00:00Z'),
      filteredEvents: [],
      events: [],
      setSelectedDate: vi.fn(),
      onEventSelect: vi.fn(),
      onCreateEventRange: vi.fn(),
      t: (key: string) =>
        (
          ({
            'features.calendar.actions.createEvent': 'Create event',
            'features.events.cohosts.overviewTab': 'Overview',
            'features.events.cohosts.manageTab': 'Manage',
          }) as Record<string, string>
        )[key] ?? 'Calendar',
    };
  },
}));

vi.mock('@/zero/rbac', () => ({
  usePermissions: () => ({
    can: (action: string, resource: string) =>
      action === 'manage' &&
      ((resource === 'groups' && permissions.canManageGroup) ||
        (resource === 'events' && permissions.canManageEvents)),
    canCreate: () => permissions.canCreateEvents,
  }),
}));

vi.mock('@/features/groups/ui/GroupEventCohostManagement', () => ({
  GroupEventCohostManagement: ({ groupId }: { groupId: string }) => (
    <p>Co-host management for {groupId}</p>
  ),
}));

vi.mock('@/features/events/ui/calendar/SharedCalendarHeader', () => ({
  SharedCalendarHeader: ({
    actions,
    setViewMode,
  }: {
    actions?: ReactNode;
    setViewMode: (view: string) => void;
  }) => (
    <header>
      {actions}
      <button type="button" onClick={() => setViewMode('list')}>
        Show cards
      </button>
    </header>
  ),
}));

vi.mock('@/features/events/ui/calendar/CalendarSearchFilter', () => ({
  CalendarSearchFilter: () => null,
}));

vi.mock('@/features/events/ui/calendar/CalendarViewContainer', () => ({
  CalendarViewContainer: ({ viewMode }: { viewMode: string }) => <p>Calendar view: {viewMode}</p>,
}));

import { Route } from '../_authed/group/$id/events';

afterEach(() => {
  cleanup();
  permissions.canCreateEvents = true;
  permissions.canManageGroup = false;
  permissions.canManageEvents = false;
  permissions.search = {};
  permissions.navigate.mockClear();
  permissions.date.mockClear();
});

describe('authenticated group events route', () => {
  it('renders the event creation action as a stable native deep link', () => {
    const Page = (Route as unknown as { component: ComponentType }).component;
    render(<Page />);

    const action = screen.getByRole('link', { name: 'Create event' });
    expect(action.getAttribute('data-action-id')).toBe('routes.group-events.event.create');
    expect(action.getAttribute('href')).toBe('/create/event?groupId=group-1');
    action.focus();
    expect(document.activeElement).toBe(action);
    fireEvent.change(screen.getByLabelText('Calendar'), { target: { value: '2026-09-18' } });
    expect(permissions.date).toHaveBeenCalledWith('2026-09-18');
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.queryByText('Co-host management for group-1')).toBeNull();
  });

  it('shows the overview for a direct manage URL without the group event permission', () => {
    permissions.canManageGroup = true;
    permissions.search = { tab: 'manage' };
    const Page = (Route as unknown as { component: ComponentType }).component;
    render(<Page />);

    expect(screen.getByText('Calendar view: month')).toBeTruthy();
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.queryByText('Co-host management for group-1')).toBeNull();
  });

  it('switches tabs for group event managers and preserves the calendar view', async () => {
    permissions.canManageEvents = true;
    const user = userEvent.setup();
    const Page = (Route as unknown as { component: ComponentType }).component;
    const { rerender } = render(<Page />);

    expect(screen.getByRole('tab', { name: 'Overview', selected: true })).toBeTruthy();
    expect(screen.queryByText('Co-host management for group-1')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Show cards' }));
    expect(screen.getByText('Calendar view: list')).toBeTruthy();

    await user.click(screen.getByRole('tab', { name: 'Manage' }));
    permissions.search = permissions.navigate.mock.lastCall?.[0].search(permissions.search);
    expect(permissions.search).toEqual({ tab: 'manage' });
    rerender(<Page />);
    expect(screen.getByText('Co-host management for group-1')).toBeTruthy();
    expect(screen.queryByText('Calendar view: list')).toBeNull();

    await user.click(screen.getByRole('tab', { name: 'Overview' }));
    permissions.search = permissions.navigate.mock.lastCall?.[0].search(permissions.search);
    rerender(<Page />);
    expect(screen.getByText('Calendar view: list')).toBeTruthy();
  });

  it('opens the Manage tab from a direct URL for a group event manager', () => {
    permissions.canManageEvents = true;
    permissions.search = { tab: 'manage' };
    const Page = (Route as unknown as { component: ComponentType }).component;
    render(<Page />);
    expect(screen.getByRole('tab', { name: 'Manage', selected: true })).toBeTruthy();
    expect(screen.getByText('Co-host management for group-1')).toBeTruthy();
  });

  it('hides creation when the member cannot create events', () => {
    permissions.canCreateEvents = false;
    const Page = (Route as unknown as { component: ComponentType }).component;
    render(<Page />);

    expect(screen.queryByRole('link', { name: 'Create event' })).toBeNull();
  });
});
