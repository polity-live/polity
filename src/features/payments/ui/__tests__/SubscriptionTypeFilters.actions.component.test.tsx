/* @vitest-environment jsdom */

import { cleanup, render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SubscriptionTypeFilters } from '../SubscriptionTypeFilters';
import type { FilterType } from '../../hooks/useSubscriptionsFilters';

afterEach(cleanup);

describe('SubscriptionTypeFilters actions', () => {
  it('selects every subscription type through a stable keyboard-focusable trigger', async () => {
    const user = userEvent.setup();
    const onFilterChange = vi.fn();
    const counts = { all: 6, users: 1, groups: 1, amendments: 1, events: 1, blogs: 1 };
    function Filters() {
      const [filterType, setFilterType] = useState<FilterType>('all');
      return (
        <SubscriptionTypeFilters
          filterType={filterType}
          counts={counts}
          onFilterChange={type => {
            setFilterType(type);
            onFilterChange(type);
          }}
        />
      );
    }
    const { container } = render(<Filters />);
    const types = ['all', 'users', 'groups', 'amendments', 'events', 'blogs'] as const;
    const actions = types.map(
      type =>
        container.querySelector(
          `[data-action-id="payments.subscription-filter.${type}"]`
        ) as HTMLButtonElement
    );

    expect(actions.every(Boolean)).toBe(true);
    expect(actions[0].getAttribute('data-state')).toBe('active');
    await user.tab();
    expect(document.activeElement).toBe(actions[0]);
    for (const action of actions.slice(1)) {
      await user.keyboard('{ArrowRight}');
      expect(document.activeElement).toBe(action);
      expect(action.getAttribute('aria-selected')).toBe('true');
    }

    expect(onFilterChange.mock.calls.map(call => call[0])).toEqual([
      'users',
      'groups',
      'amendments',
      'events',
      'blogs',
    ]);
  });
});
