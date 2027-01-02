// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { waitFor, act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DropdownMenu, DropdownMenuContent } from '@/features/shared/ui/ui/dropdown-menu';
import { APP_SURFACES, POLITY_THEME } from '@/features/shared/appearance-theme';
import { useThemeStore } from '@/features/shared/global-state/theme.store';
import { DesignMenu, DesignToggle } from '../DesignMenu';
const prefs = vi.hoisted(() => ({ isLoading: false }));
const save = vi.hoisted(() => vi.fn());
vi.mock('@/zero/preferences/usePreferenceState', () => ({
  usePreferenceState: () => prefs,
}));
vi.mock('@/zero/preferences/usePreferenceActions', () => ({
  usePreferenceActions: () => ({ updateAppearanceTheme: save }),
}));
function menu() {
  return render(
    <DropdownMenu open>
      <DropdownMenuContent>
        <DesignMenu />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
afterEach(() => {
  cleanup();
  save.mockReset();
  prefs.isLoading = false;
  useThemeStore.setState({ appearanceTheme: POLITY_THEME });
});
it('selects the primary navigation design without changing brightness', () => {
  const brightness = useThemeStore.getState().theme;
  menu();
  const options = screen.getAllByRole('menuitemradio');
  expect(options.map(item => item.textContent)).toEqual(['Earth', 'White', 'Glass']);
  expect(options[0].getAttribute('aria-checked')).toBe('true');
  const white = screen.getByRole('menuitemradio', { name: 'White' });
  expect(white.getAttribute('data-action-id')).toBe('navigation.design.select');
  white.focus();
  expect(document.activeElement).toBe(white);
  fireEvent.keyDown(white, { key: 'Enter' });
  expect(save).toHaveBeenLastCalledWith(APP_SURFACES[0].id);
  expect(useThemeStore.getState().appearanceTheme.slug).toBe('white');
  fireEvent.click(screen.getByRole('menuitemradio', { name: 'Glass' }));
  expect(save).toHaveBeenLastCalledWith(APP_SURFACES[1].id);
  expect(useThemeStore.getState().appearanceTheme.slug).toBe('glass');
  fireEvent.click(screen.getByRole('menuitemradio', { name: 'Earth' }));
  expect(save).toHaveBeenLastCalledWith(null);
  expect(useThemeStore.getState().theme).toBe(brightness);
});
it('disables the design menu while preferences load', () => {
  prefs.isLoading = true;
  menu();
  const glass = screen.getByRole('menuitemradio', { name: 'Glass' });
  expect(glass.getAttribute('aria-disabled')).toBe('true');
  fireEvent.click(glass);
  expect(save).not.toHaveBeenCalled();
});
it('restores the previous design when a local update fails', async () => {
  save.mockReturnValue({ client: Promise.resolve({ type: 'error' }) });
  menu();
  await act(async () => {
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Glass' }));
  });
  expect(useThemeStore.getState().appearanceTheme.id).toBe(POLITY_THEME.id);
});
it('opens the design popover and chooses each theme without changing the light setting', async () => {
  const brightness = useThemeStore.getState().theme;
  render(<DesignToggle small />);
  const trigger = screen.getByRole('button', { name: 'Design' });
  for (const [name, theme] of [
    ['White', APP_SURFACES[0]],
    ['Glass', APP_SURFACES[1]],
    ['Earth', POLITY_THEME],
  ] as const) {
    fireEvent.click(trigger);
    const option = await screen.findByRole('button', { name });
    expect(option.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(option);
    expect(useThemeStore.getState().appearanceTheme.id).toBe(theme.id);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  }
  expect(save).toHaveBeenLastCalledWith(null);
  expect(useThemeStore.getState().theme).toBe(brightness);
});
it('keeps design popover choices disabled while loading', async () => {
  prefs.isLoading = true;
  render(<DesignToggle />);
  fireEvent.click(screen.getByRole('button', { name: 'Design' }));
  const white = await screen.findByRole('button', { name: 'White' });
  expect(white.hasAttribute('disabled')).toBe(true);
  fireEvent.click(white);
  expect(save).not.toHaveBeenCalled();
});
it('opens the palette by keyboard and restores focus on Escape', async () => {
  const user = userEvent.setup();
  render(<DesignToggle />);
  const trigger = screen.getByRole('button', { name: 'Design' });
  trigger.focus();
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
  await user.keyboard('{Enter}');
  expect(await screen.findByRole('button', { name: 'Glass' })).toBeTruthy();
  await user.keyboard('{Escape}');
  await waitFor(() => expect(document.activeElement).toBe(trigger));
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
});
it('restores the selected palette after a rejected preference write', async () => {
  save.mockReturnValue({
    client: Promise.resolve({ type: 'error', error: { message: 'unauthorized' } }),
  });
  render(<DesignToggle />);
  fireEvent.click(screen.getByRole('button', { name: 'Design' }));
  const option = await screen.findByRole('button', { name: 'Glass' });
  await act(async () => {
    fireEvent.click(option);
  });
  expect(save).toHaveBeenCalledWith(APP_SURFACES[1].id);
  expect(useThemeStore.getState().appearanceTheme.id).toBe(POLITY_THEME.id);
});
