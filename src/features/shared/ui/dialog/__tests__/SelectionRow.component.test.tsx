// @vitest-environment jsdom
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, it, expect, vi } from 'vitest';
import { SelectionRow, SelectionLabel } from '../SelectionRow';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('previews long identities by keyboard without selecting and keeps focus on collapse', async () => {
  const user = userEvent.setup();
  const select = vi.fn();
  const name = 'María Fernanda von Hohenstein-Winterberg del Río';
  const detail = '@maria.fernanda.von.hohenstein.winterberg.del.rio';
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(200);
  vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockImplementation(function (this: Element) {
    return this.textContent === detail ? 450 : 180;
  });
  const example = (handle: string) => (
    <SelectionRow name={name} detail={handle}>
      <button type="button" onClick={select}>
        <SelectionLabel name={name} detail={handle} />
      </button>
    </SelectionRow>
  );
  const { rerender } = render(example('@maria'));
  expect(screen.getAllByRole('button')).toHaveLength(1);
  rerender(example(detail));
  const toggle = screen.getByRole('button', { expanded: false });
  toggle.focus();
  await user.keyboard('{Enter}');
  expect(screen.getByRole('button', { expanded: true })).toBe(toggle);
  expect(screen.getByText(detail).closest('[data-expanded]')?.getAttribute('data-expanded')).toBe(
    'true'
  );
  await user.keyboard(' ');
  expect(document.activeElement).toBe(toggle);
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  expect(select).not.toHaveBeenCalled();
  await user.click(screen.getByText(name));
  expect(select).toHaveBeenCalledOnce();
});
