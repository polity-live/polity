/* @vitest-environment jsdom */

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BUILTIN_THEMES } from '@/features/shared/appearance-theme';

const boundary = vi.hoisted(() => ({ rows: [] as unknown[], mutate: vi.fn() }));
vi.mock('@rocicorp/zero/react', () => ({
  useZero: () => ({ mutate: boundary.mutate }),
  useQuery: () => [boundary.rows, { type: 'complete' }],
}));
vi.mock('@/features/shared/hooks/use-translation', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  translate: (key: string) => key,
}));

import { GroupThemeSettings } from '../GroupThemeSettings';

beforeEach(() => {
  vi.useFakeTimers();
  boundary.mutate.mockReset().mockImplementation(() => ({
    client: Promise.resolve(),
    server: Promise.resolve({ type: 'success' }),
  }));
  const preset = BUILTIN_THEMES[0]!;
  boundary.rows = [
    {
      id: crypto.randomUUID(),
      slug: 'saved-feedback',
      name: 'Saved feedback',
      current_revision: {
        id: crypto.randomUUID(),
        version: 1,
        status: 'published',
        light_palette: preset.light,
        dark_palette: preset.dark,
        fonts: preset.fonts,
        text_styles: preset.textStyles,
      },
      revisions: [],
    },
  ];
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function openEditor() {
  const view = render(<GroupThemeSettings />);
  fireEvent.click(screen.getByRole('button', { name: 'pages.group.themes.edit' }));
  const save = screen.getByRole('button', { name: 'pages.group.themes.saveDraft' });
  expect((save as HTMLButtonElement).disabled).toBe(false);
  return { ...view, save };
}

describe('GroupThemeSettings saved feedback timers', () => {
  it('expires the saved indicator after 1600 milliseconds', async () => {
    const { save } = openEditor();
    await act(async () => fireEvent.click(save));
    expect(save.textContent).toContain('pages.group.themes.saved');
    act(() => vi.advanceTimersByTime(1599));
    expect(save.textContent).toContain('pages.group.themes.saved');
    act(() => vi.advanceTimersByTime(1));
    expect(save.textContent).toContain('pages.group.themes.saveDraft');
    expect(boundary.mutate).toHaveBeenCalledOnce();
  });

  it('keeps the indicator visible for a full interval after a second save', async () => {
    const { save } = openEditor();
    await act(async () => fireEvent.click(save));
    act(() => vi.advanceTimersByTime(1000));
    await act(async () => fireEvent.click(save));
    act(() => vi.advanceTimersByTime(600));
    expect(save.textContent).toContain('pages.group.themes.saved');
    act(() => vi.advanceTimersByTime(1000));
    expect(save.textContent).toContain('pages.group.themes.saveDraft');
    expect(boundary.mutate).toHaveBeenCalledTimes(2);
  });

  it('cancels the pending saved timer when the editor unmounts', async () => {
    const { save, unmount } = openEditor();
    const schedule = vi.spyOn(window, 'setTimeout');
    const cancel = vi.spyOn(window, 'clearTimeout');
    try {
      await act(async () => fireEvent.click(save));
      const savedTimer = schedule.mock.calls.findIndex(([, delay]) => delay === 1600);
      expect(savedTimer).toBeGreaterThanOrEqual(0);
      unmount();
      expect(cancel).toHaveBeenCalledWith(schedule.mock.results[savedTimer].value);
      expect(boundary.mutate).toHaveBeenCalledOnce();
    } finally {
      schedule.mockRestore();
      cancel.mockRestore();
    }
  });

  it('keeps the editor and inputs after a rejected publication and permits retry', async () => {
    interface Rejection {
      type: 'error';
      error: { type: string; message: string };
    }
    let resolveServer!: (result: Rejection) => void;
    const server = new Promise<Rejection>(resolve => {
      resolveServer = resolve;
    });
    boundary.mutate.mockReturnValueOnce({ client: Promise.resolve(), server });
    const logError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      openEditor();
      const publish = screen.getByRole('button', { name: 'pages.group.themes.publish' });
      const name = screen.getByRole('textbox', {
        name: 'pages.group.themes.name',
      }) as HTMLInputElement;
      fireEvent.change(name, { target: { value: 'New name' } });
      fireEvent.click(publish);
      expect(boundary.mutate).toHaveBeenCalledOnce();
      expect(publish.matches(':disabled')).toBe(true);
      expect(name.matches(':disabled')).toBe(true);
      await act(async () =>
        resolveServer({
          type: 'error',
          error: { type: 'app', message: 'Rejected' },
        })
      );
      expect(screen.getByRole('alert').textContent).toContain('pages.group.themes.saveFailed');
      expect(name.value).toBe('New name');
      expect(publish.matches(':disabled')).toBe(false);
      await act(async () => fireEvent.click(publish));
      expect(boundary.mutate).toHaveBeenCalledTimes(2);
      expect(screen.queryByRole('alert')).toBeNull();
      expect(screen.getByRole('heading', { name: 'pages.group.themes.title' })).toBeTruthy();
    } finally {
      logError.mockRestore();
    }
  });
});
