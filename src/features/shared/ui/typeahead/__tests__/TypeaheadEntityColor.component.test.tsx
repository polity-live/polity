/* @vitest-environment jsdom */

import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { TypeaheadResultCard } from '../TypeaheadResultCard';
import { TypeaheadSelectedCard } from '../TypeaheadSelectedCard';
import { EntitySearchBar } from '../EntitySearchBar';
import type { TypeaheadItem } from '@/features/shared/logic/typeaheadHelpers';

vi.mock('@/features/shared/ui/navigation/LinkSurface.tsx', () => ({
  LinkSurface: ({
    children,
    containerClassName,
  }: {
    children: React.ReactNode;
    containerClassName?: string;
  }) => (
    <div data-testid="selected-card-surface" className={containerClassName}>
      {children}
    </div>
  ),
}));

afterEach(cleanup);

const groupItem: TypeaheadItem = {
  id: 'group-1',
  entityType: 'group',
  label: 'Budget Circle',
  secondaryLabel: 'Working group',
  metadata: ['12 members'],
  url: '/group/group-1',
};

describe('typeahead entity color', () => {
  it('colors dropdown icon, entity badge, and metadata badge with entity tokens', () => {
    const { container } = render(<TypeaheadResultCard item={groupItem} query="" />);

    expect(
      container.querySelector('[data-slot="typeahead-entity-icon"]')?.getAttribute('class')
    ).toContain('var(--entity-group-base)');
    expect(container.querySelector('[data-slot="typeahead-entity-badge"]')?.className).toContain(
      'var(--entity-group-bg)'
    );
    expect(container.querySelector('[data-slot="typeahead-metadata-badge"]')?.className).toContain(
      'var(--entity-group-bg)'
    );
    expect(screen.getByRole('button').className).toContain('hover:bg-muted');
  });

  it('keeps the selection neutral and puts the group accent on its mark', () => {
    const { container } = render(
      <TypeaheadSelectedCard item={groupItem} variant="stacked" onRemove={() => undefined} />
    );

    const surface = screen.getByTestId('selected-card-surface');

    expect(surface.className).toContain('entity-search-card-no-spotlight');
    expect(surface.className).toContain('bg-card');
    expect(container.querySelector('[data-entity-mark=group]')).toBeTruthy();
    expect(surface.className).not.toContain('bg-gradient');
    expect(
      container.querySelector('[data-slot="typeahead-entity-icon"]')?.getAttribute('class')
    ).toContain('var(--entity-group-base)');
  });

  it('lets active filter token classes own their text color', () => {
    render(
      <EntitySearchBar
        searchQuery=""
        onSearchQueryChange={() => undefined}
        filterOptions={[
          {
            label: 'Info',
            value: 'informationRight',
            active: true,
            gradient:
              'border-[var(--badge-info-border)] bg-[var(--badge-info-bg)] text-[var(--badge-info-fg)]',
          },
        ]}
        onFilterToggle={() => undefined}
      />
    );

    const filter = screen.getByRole('button', { name: 'Info', pressed: true });
    filter.focus();

    expect(document.activeElement).toBe(filter);
    expect(filter.className).toContain('text-[var(--badge-info-fg)]');
    expect(filter.className).not.toContain('text-white');
  });
});

describe('entity search bar', () => {
  it('returns keyboard focus to the search input after clearing the query', async () => {
    function SearchWithState() {
      const [query, setQuery] = useState('Budget');
      return <EntitySearchBar searchQuery={query} onSearchQueryChange={setQuery} />;
    }

    const user = userEvent.setup();
    render(<SearchWithState />);

    const search = screen.getByRole<HTMLInputElement>('textbox');
    const clear = screen.getByRole('button', { name: 'Clear search' });
    await user.tab();
    expect(document.activeElement).toBe(search);
    await user.tab();
    expect(document.activeElement).toBe(clear);

    await user.keyboard('{Enter}');
    expect(search.value).toBe('');
    expect(document.activeElement).toBe(search);
    expect(screen.queryByRole('button', { name: 'Clear search' })).toBeNull();

    await user.keyboard('Minutes');
    expect(search.value).toBe('Minutes');
  });
});
