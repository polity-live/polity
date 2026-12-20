/* @vitest-environment jsdom */

import { renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { useEventCohostActions } from '../useEventCohostActions';
import {
  useCohostGroupOptions,
  useEventCohostsForManagement,
  useGroupEventCohostsForManagement,
} from '../useEventCohostState';

const mocks = vi.hoisted(() => ({
  mutate: vi.fn(),
  useQuery: vi.fn(),
  confirm: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}));

vi.mock('@rocicorp/zero/react', () => ({ useZero: () => ({ mutate: mocks.mutate }) }));
vi.mock('@/zero/observed-query', () => ({ useQuery: mocks.useQuery }));
vi.mock('../../mutate-with-server-check', () => ({ serverConfirmed: mocks.confirm }));
vi.mock('@/features/notifications/utils/gated-toast', () => ({
  gatedToast: { success: mocks.success, error: mocks.error },
}));
vi.mock('@/features/shared/hooks/use-translation', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

it('preserves the co-host action identity and reports only confirmed changes', async () => {
  const { result } = renderHook(useEventCohostActions);
  const event = '10000000-0000-4000-8000-000000000001';
  const group = '10000000-0000-4000-8000-000000000002';
  const invitation = '10000000-0000-4000-8000-000000000003';
  const pending = { server: 'pending' };
  mocks.mutate.mockReturnValue(pending);
  mocks.confirm.mockRejectedValueOnce(new Error('Rejected')).mockResolvedValue(undefined);

  await expect(result.current.invite(event, [group])).resolves.toBe(false);
  expect(mocks.error).toHaveBeenCalledExactlyOnceWith('features.events.cohosts.saveError');
  expect(mocks.success).not.toHaveBeenCalled();
  await expect(result.current.invite(event, [group])).resolves.toBe(true);
  await expect(result.current.respond(invitation, 'accept')).resolves.toBe(true);
  await expect(result.current.respond(invitation, 'decline')).resolves.toBe(true);
  await expect(result.current.remove(invitation, 'pending')).resolves.toBe(true);
  await expect(result.current.remove(invitation, 'accepted')).resolves.toBe(true);
  expect(mocks.mutate).toHaveBeenNthCalledWith(
    2,
    expect.objectContaining({ args: { event_id: event, group_ids: [group] } })
  );
  expect(mocks.mutate).toHaveBeenNthCalledWith(
    3,
    expect.objectContaining({ args: { id: invitation, decision: 'accept' } })
  );
  expect(mocks.confirm.mock.calls).toEqual(Array.from({ length: 6 }, () => [pending]));
  expect(mocks.success.mock.calls).toEqual(
    ['invited', 'accepted', 'declined', 'withdrawn', 'removed'].map(key => [
      `features.events.cohosts.${key}`,
    ])
  );
});

it('queries event and group co-hosts separately and waits for both group option results', () => {
  const group = { id: 'group' };
  const cohosts = [{ id: 'invitation' }];
  mocks.useQuery
    .mockReturnValueOnce([cohosts, { type: 'unknown' }])
    .mockReturnValueOnce([cohosts, { type: 'complete' }])
    .mockReturnValueOnce([undefined, { type: 'unknown' }])
    .mockReturnValueOnce([[group], { type: 'complete' }])
    .mockReturnValueOnce([group, { type: 'complete' }])
    .mockReturnValueOnce([undefined, { type: 'unknown' }])
    .mockReturnValueOnce([group, { type: 'complete' }])
    .mockReturnValueOnce([[group], { type: 'complete' }]);
  const id = '10000000-0000-4000-8000-000000000001';
  expect(renderHook(() => useEventCohostsForManagement(id)).result.current).toEqual({
    cohosts,
    isLoading: true,
  });
  expect(renderHook(() => useGroupEventCohostsForManagement(id)).result.current).toEqual({
    cohosts,
    isLoading: false,
  });
  const options = renderHook(() => useCohostGroupOptions(id));
  expect(options.result.current.isLoading).toBe(true);
  options.rerender();
  expect(options.result.current.isLoading).toBe(true);
  options.rerender();
  expect(options.result.current).toEqual({
    primaryGroup: group,
    groups: [group],
    isLoading: false,
  });
});
