/* @vitest-environment jsdom */

import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { useLanguageStore } from '@/features/shared/global-state/language.store';
import { DecisionResultsNotice } from '../DecisionResultsNotice';

afterEach(() => {
  cleanup();
  useLanguageStore.getState().setLanguage('en');
});

it('announces loading and shows a localized notice when results are unavailable', () => {
  useLanguageStore.getState().setLanguage('en');
  const { rerender } = render(<DecisionResultsNotice state="loading" />);

  expect(screen.getByRole('status').textContent).toBe('Loading results');
  act(() => useLanguageStore.getState().setLanguage('de'));
  expect(screen.getByRole('status').textContent).toBe('Ergebnisse werden geladen');

  rerender(<DecisionResultsNotice state="unavailable" />);
  expect(screen.queryByRole('status')).toBeNull();
  expect(screen.getByText('Ergebnisse nicht verfügbar')).toBeTruthy();
});
