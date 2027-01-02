import { useRef } from 'react';
import { POLITY_THEME, type AppearanceThemeDefinition } from '@/features/shared/appearance-theme';
import { useThemeStore } from '@/features/shared/global-state/theme.store';
import { usePreferenceActions } from '@/zero/preferences/usePreferenceActions';

export function useSelectAppearanceTheme() {
  const { updateAppearanceTheme } = usePreferenceActions();
  const setAppearanceTheme = useThemeStore(state => state.setAppearanceTheme);
  const latest = useRef(0);
  return (theme: AppearanceThemeDefinition) => {
    const previous = useThemeStore.getState().appearanceTheme;
    setAppearanceTheme(theme);
    const request = ++latest.current;

    const mutation = updateAppearanceTheme(theme.id === POLITY_THEME.id ? null : theme.id);
    // Zero reverts rejected server writes via the subscribed preference.
    // A failed local write may emit no preference change at all.
    void mutation?.client?.then(result => {
      if (
        result.type === 'error' &&
        latest.current === request &&
        useThemeStore.getState().appearanceTheme.id === theme.id
      )
        setAppearanceTheme(previous);
    });
  };
}
