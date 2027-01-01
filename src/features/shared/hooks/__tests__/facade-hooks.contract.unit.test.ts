import { describe, expect, it, vi } from 'vitest';

import { useIsMobileScreen } from '../useIsMobileScreen';

const mocks = vi.hoisted(() => ({
  useScreenStore: vi.fn((selector: (state: { isMobileScreen: boolean }) => unknown) =>
    selector({ isMobileScreen: true })
  ),
}));

vi.mock('@/features/shared/global-state/screen.store.tsx', () => ({
  useScreenStore: (selector: (state: { isMobileScreen: boolean }) => unknown) =>
    mocks.useScreenStore(selector),
}));

describe('useIsMobileScreen', () => {
  it('selects only the mobile screen flag from the shared store', () => {
    expect(useIsMobileScreen()).toBe(true);
    expect(mocks.useScreenStore).toHaveBeenCalledOnce();
  });
});
