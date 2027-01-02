import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import '@/styles.css';
import { NewConversationDialogView } from '@/features/messages/ui/NewConversationDialogView';

afterEach(cleanup);

it('keeps search visible, previews without selecting and confines scrolling to the results', async () => {
  const select = vi.fn();
  const users = Array.from({ length: 35 }, (_, i) => ({
    id: String(i),
    first_name: i ? 'Samira' : 'María'.repeat(32),
    last_name: 'Kowalski',
    handle: i ? 'samira' : 'very-long-handle'.repeat(14),
  }));
  render(
    <NewConversationDialogView
      open
      onOpenChange={vi.fn()}
      onUserSelect={select}
      userSearchQuery=""
      onUserSearchQueryChange={vi.fn()}
      filteredUsers={users as never}
      isTargetedSearch={false}
    />
  );
  const dialog = await screen.findByRole('dialog');
  const input = screen.getByRole('textbox');
  const list = dialog.querySelector<HTMLElement>('[data-selection-results]')!;
  const toggle = dialog.querySelector<HTMLButtonElement>(
    '[data-action-id="shared.selection.preview.toggle"]'
  )!;
  for (const width of [1280, 390, 320]) {
    await page.viewport(width, 760);
    await expect.poll(() => dialog.offsetWidth).toBe(width > 640 ? 800 : width);
    list.scrollTop = 0;
    await page.elementLocator(toggle).click();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(select).not.toHaveBeenCalled();
    for (const el of [dialog, list, ...list.querySelectorAll('[data-preview-text]')]) {
      expect(el.scrollWidth).toBeLessThanOrEqual(el.clientWidth + 1);
    }
    expect(dialog.scrollHeight).toBeLessThanOrEqual(dialog.clientHeight + 1);
    const top = input.getBoundingClientRect().top;
    list.scrollTop = list.scrollHeight;
    expect(list.scrollTop).toBeGreaterThan(0);
    expect(input.getBoundingClientRect().top).toBeCloseTo(top, 0);
    list.scrollTop = 0;
    await page.elementLocator(toggle).click();
  }
  await page
    .getByRole('button', { name: /Samira Kowalski/ })
    .first()
    .click();
  expect(select).toHaveBeenCalledWith('1');
});
