/* @vitest-environment jsdom */

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { VirtualAgendaChangeRequestCardsList } from '../VirtualAgendaChangeRequestCardsList';

vi.mock('../ChangeRequestCardsList', () => ({
  ChangeRequestCardsList: ({
    agendaItemId,
    items,
    virtualize,
  }: {
    agendaItemId: string;
    items: { id: string }[];
    virtualize: boolean;
  }) => (
    <div data-testid="vote-items" data-agenda-item={agendaItemId} data-virtualize={virtualize}>
      {items.map(item => item.id).join(',')}
    </div>
  ),
}));

afterEach(cleanup);

describe('VirtualAgendaChangeRequestCardsList', () => {
  it('passes the complete sequence, including synthetic steps, to one virtual list', () => {
    const items = [{ id: 'request-1' }, { id: 'request-2' }, { id: 'synthetic-closing' }];
    render(
      <VirtualAgendaChangeRequestCardsList
        agendaItemId="agenda-1"
        items={items as never}
        editingMode="suggest_event"
        isVotingActive
        virtualize
      />
    );

    const list = screen.getByTestId('vote-items');
    expect(list.getAttribute('data-agenda-item')).toBe('agenda-1');
    expect(list.getAttribute('data-virtualize')).toBe('true');
    expect(list.textContent).toBe('request-1,request-2,synthetic-closing');
  });

  it('passes through the non-virtual list', () => {
    render(
      <VirtualAgendaChangeRequestCardsList
        agendaItemId="agenda-1"
        items={[{ id: 'direct' } as never]}
        editingMode="suggest_event"
        isVotingActive={false}
      />
    );

    const list = screen.getByTestId('vote-items');
    expect(list.getAttribute('data-virtualize')).toBe('false');
    expect(list.textContent).toBe('direct');
  });

  it('renders nothing for an empty virtualized source', () => {
    const { container } = render(
      <VirtualAgendaChangeRequestCardsList
        agendaItemId="agenda-empty"
        items={[]}
        editingMode="suggest_event"
        isVotingActive={false}
        virtualize
      />
    );

    expect(container.textContent).toBe('');
  });
});
