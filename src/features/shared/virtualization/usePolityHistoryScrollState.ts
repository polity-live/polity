import {
  getHistoryNavigationSnapshot,
  subscribeHistoryState,
  writeHistoryState,
  type ScrollHistoryState,
} from '@rocicorp/zero-virtual/core';
import { useCallback, useSyncExternalStore } from 'react';

type ScrollStates = Record<string, unknown>;

interface LegacyEntryState {
  __TSR_key?: string;
  __TSR_index?: number;
  polityVirtualizerScroll?: ScrollStates;
}

let legacyEntry: { key: string; index?: number } | undefined;
let legacySnapshot: ScrollStates | null = null;

function getLegacyNavigationSnapshot() {
  const state = window.history.state as LegacyEntryState | null;
  const key = state?.__TSR_key ?? window.location.href;
  const index = state?.__TSR_index;
  if (legacyEntry?.key === key) return legacySnapshot;

  // TanStack replacements can change the key but keep the same history slot.
  // Preserve the last navigation snapshot across replacements and our own writes.
  if (!legacyEntry || index === undefined || index !== legacyEntry.index) {
    legacySnapshot = state?.polityVirtualizerScroll ?? null;
  }
  legacyEntry = { key, index };
  return legacySnapshot;
}

function subscribeLegacyHistory(onStoreChange: () => void) {
  // Keep the cache in sync even when a detail page has no virtualized surface mounted.
  window.addEventListener('popstate', invalidateLegacySnapshot, true);
  window.addEventListener('popstate', onStoreChange);
  return () => window.removeEventListener('popstate', onStoreChange);
}

function invalidateLegacySnapshot() {
  legacyEntry = undefined;
}

function writeLegacyHistoryState(key: string, value: unknown) {
  const state = window.history.state as LegacyEntryState | null;
  // Use the browser method so an update to scroll state does not notify the router.
  try {
    History.prototype.replaceState.call(
      window.history,
      {
        ...state,
        polityVirtualizerScroll: { ...state?.polityVirtualizerScroll, [key]: value },
      },
      ''
    );
  } catch (error) {
    // Some browsers rate-limit writes during long scroll sessions.
    if (!(error instanceof DOMException) || error.name !== 'SecurityError') throw error;
  }
}

const getServerSnapshot = () => null;

export function usePolityHistoryScrollState<TStartRow>(
  key: string
): [ScrollHistoryState<TStartRow> | null, (state: ScrollHistoryState<TStartRow> | null) => void] {
  const hasNavigationApi = typeof window !== 'undefined' && Boolean(window.navigation);
  const snapshot = useSyncExternalStore(
    hasNavigationApi ? subscribeHistoryState : subscribeLegacyHistory,
    hasNavigationApi ? getHistoryNavigationSnapshot : getLegacyNavigationSnapshot,
    getServerSnapshot
  ) as ScrollStates | null;
  const setState = useCallback(
    (state: ScrollHistoryState<TStartRow> | null) => {
      if (hasNavigationApi) writeHistoryState(key, state);
      else writeLegacyHistoryState(key, state);
    },
    [hasNavigationApi, key]
  );
  return [(snapshot?.[key] as ScrollHistoryState<TStartRow> | undefined) ?? null, setState];
}
