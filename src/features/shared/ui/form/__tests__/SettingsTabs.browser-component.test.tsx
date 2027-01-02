import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '@/styles.css';
import { Button } from '../../ui/button';
import { FormActions } from '../FormActions';
import { SettingsActionBar, SettingsPage, SettingsTabs } from '../SettingsLayout';

it('keeps the active tab visible on resize and selection without stealing focus', async () => {
  await page.viewport(900, 600);
  const tabs = ['Profile', 'Appearance', 'Subscriptions', 'Security', 'Notifications'].map(
    value => ({ value, label: value })
  );
  function view(value: string) {
    return (
      <>
        <input aria-label="Outside" />
        <SettingsTabs value={value} tabs={tabs}>
          Contents
        </SettingsTabs>
      </>
    );
  }
  const { rerender } = render(view('Notifications'));
  const field = screen.getByRole('textbox');
  field.focus();
  const list = screen.getByRole('tablist');
  const inside = () => {
    const rect = screen.getByRole('tab', { selected: true }).getBoundingClientRect();
    const rail = list.getBoundingClientRect();
    return rect.left >= rail.left && rect.right <= rail.right;
  };
  expect(list.scrollLeft).toBe(0);
  await page.viewport(320, 600);
  await expect.poll(inside).toBe(true);
  expect(list.scrollLeft).toBeGreaterThan(0);
  rerender(view('Profile'));
  await expect.poll(inside).toBe(true);
  expect(document.activeElement).toBe(field);
  expect(window.scrollX).toBe(0);
});

it.each([false, true])(
  'keeps both settings actions above the bottom navigation (wrapped %s)',
  async wrapped => {
    await page.viewport(320, 640);
    const { container } = render(
      <div className="fixed inset-0 overflow-auto px-4 [--app-shell-mobile-bottom-offset:5rem] md:[--app-shell-mobile-bottom-offset:0rem]">
        <SettingsPage title="Profil" headingMode="none">
          <div style={{ height: 1600 }} />
          <SettingsActionBar
            className={
              wrapped ? undefined : 'flex flex-col-reverse gap-2 sm:flex-row sm:justify-end'
            }
          >
            {wrapped ? (
              <FormActions
                onCancel={() => undefined}
                cancelLabel="Abbrechen"
                submitLabel="Profil speichern"
              />
            ) : (
              <>
                <Button variant="outline">Abbrechen</Button>
                <Button>Änderungen speichern</Button>
              </>
            )}
          </SettingsActionBar>
        </SettingsPage>
        <nav className="fixed inset-x-0 bottom-0 z-40 h-20 md:hidden" />
      </div>
    );
    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(2);
    const usable = () =>
      buttons.every(button => {
        const { x, y, width, height } = button.getBoundingClientRect();
        return (
          width > 0 &&
          height >= 44 &&
          button.scrollWidth <= button.clientWidth &&
          button.contains(document.elementFromPoint(x + width / 2, y + height / 2))
        );
      });
    const bar = container.querySelector('[data-slot=settings-action-bar]');
    const clearance = () => innerHeight - (bar?.getBoundingClientRect().bottom ?? innerHeight);
    await expect.poll(usable).toBe(true);
    expect(clearance()).toBeGreaterThanOrEqual(80);
    container.firstElementChild?.scrollTo(0, 350);
    await page.viewport(667, 375);
    await expect.poll(usable).toBe(true);
    expect(clearance()).toBeGreaterThanOrEqual(80);
    await page.viewport(1200, 800);
    await expect.poll(usable).toBe(true);
    expect(clearance()).toBeLessThan(32);
  }
);
