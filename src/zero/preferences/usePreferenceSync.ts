import { useCallback, useEffect, useRef } from 'react';
import { useZero } from '@rocicorp/zero/react';
import { usePreferenceState } from './usePreferenceState';
import { mutators } from '../mutators';
import { useThemeStore } from '@/features/shared/global-state/theme.store';
import { useLanguageStore } from '@/features/shared/global-state/language.store';
import { useNavigationStore } from '@/features/navigation/state/navigation.store';
import { onServerError } from '../mutate-with-server-check';
import type { ThemeType } from '@/features/shared/global-state/theme.store';
import type { Language } from '@/features/shared/global-state/language.store';
import type { NavigationView } from '@/features/navigation/types/navigation.types';
import { useDisplayCurrencyStore } from '@/features/shared/global-state/currency.store';
import { createClient } from '@/lib/supabase/client';

/**
 * Bidirectional sync between persisted DB preferences and Zustand stores.
 * Must be called inside ZeroProvider (authenticated shell only).
 *
 * 1. On query updates: DB → Zustand (including the refresh after a cached result)
 * 2. On store changes: Zustand → DB (persists preferences)
 */
export function usePreferenceSync() {
  const zero = useZero();
  const { preference, isLoading } = usePreferenceState();
  const hasSynced = useRef(false);
  const previousPreference = useRef<typeof preference>(undefined);
  const pendingWrites = useRef(new Map<string, Promise<unknown>>());
  const preferenceRef = useRef(preference);
  preferenceRef.current = preference;

  const isLoadingRef = useRef(isLoading);
  isLoadingRef.current = isLoading;

  const setTheme = useThemeStore(state => state.setTheme);
  const theme = useThemeStore(state => state.theme);

  const setLanguage = useLanguageStore(state => state.setLanguage);
  const language = useLanguageStore(state => state.language);

  const setNavigationView = useNavigationStore(state => state.setNavigationView);
  const navigationView = useNavigationStore(state => state.navigationView);
  const setDisplayCurrency = useDisplayCurrencyStore(state => state.setDisplayCurrency);

  // Track previous values to avoid writing back what we just loaded
  const prevTheme = useRef(theme);
  const prevLanguage = useRef(language);
  const prevNavigationView = useRef(navigationView);

  const persistField = useCallback(
    (fields: Record<string, string>) => {
      // Skip if preference data is still loading — a null preferenceRef
      // during loading does NOT mean the row doesn't exist on the server.
      if (isLoadingRef.current) return;

      const pref = preferenceRef.current;
      const mutation = pref
        ? mutators.preferences.update({ id: pref.id, ...fields })
        : mutators.preferences.create({
            id: crypto.randomUUID(),
            create_form_style: 'carousel',
            theme: 'system',
            language: 'en',
            display_currency: 'EUR',
            navigation_view: 'asButtonList',
            group_network_layouts: {},
            ...fields,
          });
      const result = zero.mutate(mutation);
      const writtenFields = Object.keys(fields);
      const writes = pendingWrites.current;
      for (const field of writtenFields) writes.set(field, result.server);

      const clearCompletedWrite = () => {
        for (const field of writtenFields) {
          if (writes.get(field) === result.server) writes.delete(field);
        }
      };
      void result.server.then(clearCompletedWrite, clearCompletedWrite);
      onServerError(result, msg =>
        console.error(pref ? 'Preference update failed:' : 'Preference create failed:', msg)
      );
    },
    [zero]
  );

  const persistAuthLanguage = useCallback(async (nextLanguage: Language) => {
    const { error } = await createClient().auth.updateUser({
      data: { language: nextLanguage },
    });
    if (error) {
      console.error('Auth language update failed:', error.message);
    }
  }, []);

  useEffect(() => {
    const initializing = !hasSynced.current;
    const previous = previousPreference.current;
    const current = isLoading ? undefined : preference;
    if (current) previousPreference.current = current;

    if (initializing) {
      if (!current) return;
      hasSynced.current = true;
      setDisplayCurrency(current.display_currency ?? 'EUR');

      // Trigger-created defaults leave the browser in charge of the first preference values.
      if (current.created_at === current.updated_at) {
        prevTheme.current = theme;
        prevLanguage.current = language;
        prevNavigationView.current = navigationView;
        persistField({ theme, language, navigation_view: navigationView });
        return;
      }
    }

    function syncField<Value extends string>(
      field: string,
      value: Value,
      lastValue: { current: Value },
      serverValue: Value | undefined,
      previousServerValue: Value | undefined,
      apply: (next: Value) => void
    ): boolean {
      if (!initializing && value !== lastValue.current) {
        lastValue.current = value;
        persistField({ [field]: value });
        return true;
      }

      // Cached query data can be followed by a newer snapshot after reload. While a local
      // change is being saved, its older query snapshots must not replace the current input.
      if (
        serverValue &&
        (initializing || serverValue !== previousServerValue) &&
        !pendingWrites.current.has(field)
      ) {
        lastValue.current = serverValue;
        apply(serverValue);
      }
      return false;
    }

    syncField(
      'theme',
      theme,
      prevTheme,
      current?.theme as ThemeType,
      previous?.theme as ThemeType,
      setTheme
    );
    if (
      syncField(
        'language',
        language,
        prevLanguage,
        current?.language as Language,
        previous?.language as Language,
        setLanguage
      )
    ) {
      void persistAuthLanguage(language);
    }
    syncField(
      'navigation_view',
      navigationView,
      prevNavigationView,
      current?.navigation_view as NavigationView,
      previous?.navigation_view as NavigationView,
      setNavigationView
    );
  }, [
    preference,
    isLoading,
    setTheme,
    setLanguage,
    setNavigationView,
    setDisplayCurrency,
    theme,
    language,
    navigationView,
    persistField,
    persistAuthLanguage,
  ]);
}
