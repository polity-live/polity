import { render, screen } from '@testing-library/react';
import { Calendar } from 'lucide-react';
import { expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '@/styles.css';
import { SubscriptionTypeFilters } from '@/features/payments/ui/SubscriptionTypeFilters';
import { SubscriptionsTable } from '@/features/payments/ui/SubscriptionsTable';
import { MembershipStatusTable } from '../MembershipStatusTable';
import type { FilterableRecord } from '../../hooks/useUserMembershipsFilters';

vi.mock('@/features/groups/hooks/useGroupConflictPreflight', () => ({
  useGroupConflictPreflight: () => ({ blocking: false, isLoading: false }),
}));

const event = { id: 'event-1', title: 'Bezirksrat für Mobilität und Stadtentwicklung' };
const item = { id: 'p1', event, created_at: Date.UTC(2026, 3, 7, 12) };
const tableFits = (table: HTMLTableElement) => {
  const viewport = table.parentElement!;
  expect(viewport.scrollWidth).toBeLessThanOrEqual(viewport.clientWidth);
  const row = table.rows[1]!;
  // An inline-size-contained title used to shrink to a single character.
  expect(row.clientHeight).toBeLessThan(290);
  const title = row.querySelector<HTMLElement>('[title]')!;
  expect(title.offsetWidth).toBeGreaterThan(105);
  for (const cell of row.cells) {
    expect(cell.scrollWidth, cell.dataset.column).toBeLessThanOrEqual(cell.clientWidth + 1);
  }
  for (const button of row.querySelectorAll('button')) {
    expect(button.offsetHeight).toBeGreaterThanOrEqual(44);
  }
};
it.each(['active', 'invited', 'requested'] as const)(
  'shows a complete %s membership on small screens',
  async statusType => {
    await page.viewport(320, 740);
    const leave = vi.fn();
    render(
      <div className="px-4">
        <MembershipStatusTable
          title="Events"
          description="Participation"
          items={[{ ...item, status: statusType } as FilterableRecord]}
          statusType={statusType}
          icon={Calendar}
          fallbackIcon={Calendar}
          entityKey="event"
          getEntityHref={() => '#event'}
          onLeave={leave}
        />
      </div>
    );
    expect(screen.getByText('Participant')).toBeTruthy();
    const table = screen.getByRole('table') as HTMLTableElement;
    for (const width of [320, 390, 667, 820]) {
      await page.viewport(width, 740);
      tableFits(table);
    }
    if (statusType !== 'active') return;
    await page.viewport(320, 740);
    const open = screen.getByRole('button', { name: 'Leave' });
    open.focus();
    await userEvent.keyboard('{Enter}');
    const dialog = await screen.findByRole('alertdialog');
    await expect.poll(() => Math.round(dialog.getBoundingClientRect().bottom)).toBe(innerHeight);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancel' }));
    await userEvent.keyboard('{Escape}');
    await expect.poll(() => screen.queryByRole('alertdialog')).toBeNull();
    expect(leave).not.toHaveBeenCalled();
    await expect.poll(() => document.activeElement === open, { timeout: 1000 }).toBe(true);
  }
);
it('keeps the active subscription filter, entity and action visible on resize', async () => {
  await page.viewport(1024, 740);
  const remove = vi.fn();
  render(
    <div className="px-4">
      <SubscriptionTypeFilters
        filterType="events"
        counts={{ all: 1, events: 1, users: 0, groups: 0, blogs: 0, amendments: 0 }}
        onFilterChange={vi.fn()}
      />
      <SubscriptionsTable
        subscriptions={[item]}
        onUnsubscribe={remove}
        getSubscriptionHref={() => '#event'}
      />
    </div>
  );
  const tab = screen.getByRole('tab', { selected: true });
  const list = screen.getByRole('tablist');
  const table = screen.getByRole('table') as HTMLTableElement;
  for (const width of [320, 390, 667]) {
    await page.viewport(width, 740);
    await expect
      .poll(() => tab.getBoundingClientRect().right <= list.getBoundingClientRect().right)
      .toBe(true);
    tableFits(table);
  }
  expect(table.querySelector('[data-entity-mark=event]')).toBeTruthy();
  expect(remove).not.toHaveBeenCalled();
});
