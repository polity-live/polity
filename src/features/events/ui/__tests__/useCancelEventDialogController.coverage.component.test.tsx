/* @vitest-environment jsdom */

import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useCancelEventDialogController } from '../useCancelEventDialogController';

const mocks = vi.hoisted(() => ({
  cancelEvent: vi.fn(),
  cancelQuery: vi.fn(),
  eventsQuery: vi.fn(),
  agendaItems: [{ id: 'item-1' }, { id: 'item-2' }] as any[],
  availableEvents: [{ id: 'event-2' }] as any[],
}));

vi.mock('@/features/shared/hooks/use-translation', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock('../../hooks/useCancelEvent', () => ({
  useCancelEvent: (...args: unknown[]) => {
    mocks.cancelQuery(...args);
    return {
      isLoading: false,
      agendaItems: mocks.agendaItems,
      cancelEvent: mocks.cancelEvent,
    };
  },
}));
vi.mock('@/zero/events/useEventState', () => ({
  useEventsByGroup: (...args: unknown[]) => {
    mocks.eventsQuery(...args);
    return { events: mocks.availableEvents };
  },
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.cancelEvent.mockResolvedValue(undefined);
  mocks.agendaItems = [{ id: 'item-1' }, { id: 'item-2' }];
  mocks.availableEvents = [{ id: 'event-2' }];
});

describe('useCancelEventDialogController coverage', () => {
  it('toggles items, selects and clears all, validates, and emits sparse and complete cancels', async () => {
    const onOpenChange = vi.fn();
    const { result, rerender } = renderHook(
      ({ open }) =>
        useCancelEventDialogController({
          eventId: 'event-1',
          open,
          onOpenChange,
          groupId: 'group-1',
        }),
      { initialProps: { open: false } }
    );
    expect(mocks.cancelQuery).toHaveBeenLastCalledWith('event-1', false);
    expect(mocks.eventsQuery).toHaveBeenLastCalledWith(undefined, 'event-1');
    await act(async () => result.current.handleCancel());
    expect(mocks.cancelEvent).not.toHaveBeenCalled();
    act(() => result.current.handleItemToggle('item-1'));
    act(() => result.current.handleItemToggle('item-2'));
    act(() => result.current.handleItemToggle('item-1'));
    expect(result.current.selectedItems).toEqual(['item-2']);
    act(() => result.current.handleSelectAll());
    expect(result.current.selectedItems).toEqual(['item-1', 'item-2']);
    act(() => result.current.handleSelectAll());
    expect(result.current.selectedItems).toEqual([]);

    act(() => result.current.setReason('  Sparse reason  '));
    await act(async () => result.current.handleCancel());
    expect(mocks.cancelEvent).toHaveBeenLastCalledWith({
      eventId: 'event-1',
      reason: 'Sparse reason',
      reassignToEventId: undefined,
      itemsToReassign: undefined,
    });

    act(() => {
      result.current.setReason(' Complete ');
      result.current.setSelectedItems(['item-1']);
      result.current.setTargetEventId('event-2');
    });
    await act(async () => result.current.handleCancel());
    expect(mocks.cancelEvent).toHaveBeenLastCalledWith({
      eventId: 'event-1',
      reason: 'Complete',
      reassignToEventId: 'event-2',
      itemsToReassign: ['item-1'],
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);

    rerender({ open: true });
    expect(mocks.cancelQuery).toHaveBeenLastCalledWith('event-1', true);
    expect(mocks.eventsQuery).toHaveBeenLastCalledWith('group-1', 'event-1');
    expect(result.current).toMatchObject({ reason: '', selectedItems: [], targetEventId: '' });
  });

  it('keeps the selection open when a transfer fails and requires a destination', async () => {
    const onOpenChange = vi.fn();
    const { result } = renderHook(() =>
      useCancelEventDialogController({ eventId: 'event-1', open: true, onOpenChange })
    );
    act(() => {
      result.current.setReason('Room closed');
      result.current.setSelectedItems(['item-1']);
    });
    await act(() => result.current.handleCancel());
    expect(mocks.cancelEvent).not.toHaveBeenCalled();

    act(() => result.current.setTargetEventId('event-2'));
    mocks.cancelEvent.mockRejectedValueOnce(new Error('Transfer failed'));
    await act(() => result.current.handleCancel());
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({
      reason: 'Room closed',
      selectedItems: ['item-1'],
      targetEventId: 'event-2',
    });

    await act(() => result.current.handleCancel());
    expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(false);
  });
});
