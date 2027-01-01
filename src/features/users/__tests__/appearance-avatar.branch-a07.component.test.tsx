/* @vitest-environment jsdom */

import { cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const basePalette = {
    background: '#fff',
    foreground: '#111',
    card: '#eee',
    border: '#ccc',
    secondary: '#ddd',
    primary: '#00f',
    primaryForeground: '#fff',
    accent: '#0ff',
  };
  const polity = {
    id: 'polity',
    name: 'Polity',
    kind: 'builtin',
    fonts: { sans: 'sans', display: 'display' },
    light: basePalette,
    dark: { ...basePalette, secondary: '#222', background: '#000' },
  };
  return {
    polity,
    group: { ...polity, id: 'group', name: 'Group', kind: 'group' },
    other: { ...polity, id: 'other', name: 'Other', kind: 'builtin' },
    themes: [] as any[],
    themesLoading: false,
    preferenceLoading: false,
    selectedId: null as string | null,
    setAppearanceTheme: vi.fn(),
    updateAppearanceTheme: vi.fn(),
    upload: vi.fn(),
    getPublicUrl: vi.fn(),
    createObjectUrl: vi.fn(),
    revokeObjectUrl: vi.fn(),
  };
});

const { polity, group, other } = mocks;

vi.mock('@/features/shared/appearance-theme', () => ({
  FONT_FAMILIES: { sans: 'Arial', display: 'Georgia' },
  POLITY_THEME: mocks.polity,
}));
vi.mock('@/features/shared/hooks/use-translation', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  translate: (key: string) => key,
}));
vi.mock('@/features/shared/global-state/theme.store', () => ({
  useThemeStore: Object.assign(
    (selector: (state: { setAppearanceTheme: typeof mocks.setAppearanceTheme }) => unknown) =>
      selector({ setAppearanceTheme: mocks.setAppearanceTheme }),
    {
      getState: () => ({
        appearanceTheme: mocks.setAppearanceTheme.mock.calls.at(-1)?.[0] ?? mocks.polity,
      }),
    }
  ),
}));
vi.mock('@/zero/appearance-themes/hooks', () => ({
  useAvailableAppearanceThemes: () => ({ themes: mocks.themes, isLoading: mocks.themesLoading }),
}));
vi.mock('@/zero/preferences/usePreferenceActions', () => ({
  usePreferenceActions: () => ({ updateAppearanceTheme: mocks.updateAppearanceTheme }),
}));
vi.mock('@/zero/preferences/usePreferenceState', () => ({
  usePreferenceState: () => ({
    appearanceThemeId: mocks.selectedId,
    isLoading: mocks.preferenceLoading,
  }),
}));
vi.mock('@/features/shared/ui/ui/button', () => ({
  Button: ({ children, ...props }: any) => <button {...props}>{children}</button>,
}));
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    storage: { from: () => ({ upload: mocks.upload, getPublicUrl: mocks.getPublicUrl }) },
  }),
}));

import { useAvatarUpload } from '../hooks/useAvatarUpload';
import { AppearanceThemeSelector } from '../ui/AppearanceThemeSelector';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.themes = [polity, group, other];
  mocks.themesLoading = false;
  mocks.preferenceLoading = false;
  mocks.selectedId = null;
  mocks.upload.mockResolvedValue({ error: null });
  mocks.getPublicUrl.mockReturnValue({ data: { publicUrl: 'https://cdn/avatar' } });
  mocks.createObjectUrl.mockReturnValue('blob:avatar');
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = mocks.createObjectUrl;
      static revokeObjectURL = mocks.revokeObjectUrl;
    }
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('appearance and avatar branches A07', () => {
  it('shows loading for either data source', () => {
    mocks.themesLoading = true;
    const view = render(<AppearanceThemeSelector />);
    expect(screen.getByText('common.loading.default')).toBeTruthy();
    mocks.themesLoading = false;
    mocks.preferenceLoading = true;
    view.rerender(<AppearanceThemeSelector />);
    expect(screen.getByText('common.loading.default')).toBeTruthy();
  });

  it('renders builtin/group and selected/unselected cards and persists null/custom ids', () => {
    const view = render(<AppearanceThemeSelector />);
    expect(screen.getAllByText('pages.user.preferences.builtinTheme')).toHaveLength(2);
    expect(screen.getByText('pages.user.preferences.groupTheme')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Polity/ }).getAttribute('aria-pressed')).toBe(
      'true'
    );
    fireEvent.click(screen.getByRole('button', { name: /Polity/ }));
    fireEvent.click(screen.getByRole('button', { name: /Group/ }));
    expect(mocks.updateAppearanceTheme).toHaveBeenCalledWith(null);
    expect(mocks.updateAppearanceTheme).toHaveBeenCalledWith('group');

    mocks.selectedId = 'group';
    view.rerender(<AppearanceThemeSelector />);
    expect(screen.getByRole('button', { name: /Group/ }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: /Other/ }).getAttribute('aria-pressed')).toBe(
      'false'
    );
  });

  it('rejects missing avatar inputs', async () => {
    const file = new File(['x'], 'avatar.png', { type: 'image/png' });
    const withoutUser = renderHook(() => useAvatarUpload(''));
    await expect(withoutUser.result.current.stageAvatar(file)).rejects.toThrow('require a file');
    const withUser = renderHook(() => useAvatarUpload('u1'));
    await expect(withUser.result.current.stageAvatar(null as never)).rejects.toThrow(
      'require a file'
    );
  });

  it('previews locally, uploads the selected draft once and releases replaced previews', async () => {
    const file = new File(['x'], 'avatar.png', { type: 'image/png' });
    const { result, unmount } = renderHook(() => useAvatarUpload('u1'));
    const avatar = await result.current.stageAvatar(file);
    expect(avatar).toBe('blob:avatar');
    await expect(result.current.resolveAvatar('')).resolves.toBeNull();
    await expect(result.current.resolveAvatar('https://cdn/existing')).resolves.toBe(
      'https://cdn/existing'
    );
    expect(mocks.upload).not.toHaveBeenCalled();

    await expect(result.current.resolveAvatar(avatar)).resolves.toBe('https://cdn/avatar');
    await expect(result.current.resolveAvatar(avatar)).resolves.toBe('https://cdn/avatar');
    expect(mocks.upload).toHaveBeenCalledTimes(1);
    expect(mocks.upload).toHaveBeenCalledWith(expect.stringMatching(/^u1\/[\da-f-]{36}$/), file, {
      upsert: true,
      contentType: 'image/png',
    });

    mocks.createObjectUrl.mockReturnValueOnce('blob:replacement');
    await result.current.stageAvatar(file);
    expect(mocks.revokeObjectUrl).toHaveBeenCalledWith(avatar);
    unmount();
    expect(mocks.revokeObjectUrl).toHaveBeenCalledWith('blob:replacement');
  });

  it('allows retrying a failed upload for the same draft', async () => {
    const error = new Error('storage down');
    mocks.upload.mockResolvedValueOnce({ error });
    const { result } = renderHook(() => useAvatarUpload('u1'));
    const avatar = await result.current.stageAvatar(new File(['x'], 'a.png'));
    await expect(result.current.resolveAvatar(avatar)).rejects.toBe(error);
    await expect(result.current.resolveAvatar(avatar)).resolves.toBe('https://cdn/avatar');
    expect(mocks.upload.mock.calls[0][0]).toBe(mocks.upload.mock.calls[1][0]);
  });
});

it('restores the previous appearance if the local preference write fails', async () => {
  mocks.updateAppearanceTheme.mockReturnValueOnce({ client: Promise.resolve({ type: 'error' }) });
  render(<AppearanceThemeSelector />);
  fireEvent.click(screen.getByRole('button', { name: /Other/ }));
  expect(mocks.setAppearanceTheme).toHaveBeenLastCalledWith(other);
  await Promise.resolve();
  expect(mocks.setAppearanceTheme).toHaveBeenLastCalledWith(polity);
});
it('does not undo a later selection when an earlier preference write fails', async () => {
  mocks.updateAppearanceTheme.mockReturnValueOnce({ client: Promise.resolve({ type: 'error' }) });
  render(<AppearanceThemeSelector />);
  fireEvent.click(screen.getByRole('button', { name: /Other/ }));
  fireEvent.click(screen.getByRole('button', { name: /Group/ }));
  await Promise.resolve();
  expect(mocks.setAppearanceTheme).toHaveBeenLastCalledWith(group);
});
