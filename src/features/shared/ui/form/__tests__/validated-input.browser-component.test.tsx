import { useState } from 'react';
import { expect, it, vi } from 'vitest';
import { act, render } from '@testing-library/react';
import { page, userEvent } from 'vitest/browser';
import { VisibilitySelector } from '../VisibilitySelector';
import { ValidatedInputField } from '../ValidatedInputField';
import '@/styles.css';

function Form() {
  const [name, setName] = useState('');
  const [selected, setSelected] = useState(false);
  return (
    <div style={{ width: 400 }}>
      <ValidatedInputField
        label="Group name"
        value={name}
        onChange={setName}
        hint="At least three characters"
      />
      <button type="button" aria-pressed={selected} onClick={() => setSelected(true)}>
        Private
      </button>
    </div>
  );
}

it('keeps the next control in place when a focused validation hint disappears', async () => {
  const view = await render(<Form />);
  try {
    const name = page.getByRole('textbox', { name: 'Group name' });
    await expect.element(name).not.toHaveAttribute('aria-expanded');
    await name.fill('Updated group');
    const button = page.getByRole('button', { name: 'Private' });
    const before = button.element().getBoundingClientRect().top;
    await button.click();
    await expect.element(button).toHaveAttribute('aria-pressed', 'true');
    expect(button.element().getBoundingClientRect().top).toBe(before);
  } finally {
    await view.unmount();
  }
});

it('keeps focus in the combobox and exposes the active suggestion while using the keyboard', async () => {
  function VenueField() {
    const [venue, setVenue] = useState('');
    return (
      <>
        <ValidatedInputField
          label="Venue"
          value={venue}
          onChange={setVenue}
          suggestions={venue ? [{ value: 'Town Hall' }, { value: 'Town Library' }] : []}
        />
        <button type="button">Next field</button>
      </>
    );
  }

  render(<VenueField />);

  const field = page.getByRole('combobox', { name: 'Venue' });
  await expect.element(field).toHaveAttribute('aria-autocomplete', 'list');
  await expect.element(field).toHaveAttribute('aria-expanded', 'false');
  await field.fill('Town');

  const hall = page.getByRole('option', { name: 'Town Hall' });
  await expect.element(hall).toBeVisible();
  await expect.element(field).toHaveAttribute('aria-activedescendant', hall.element().id);
  await userEvent.keyboard('{ArrowDown}');
  const library = page.getByRole('option', { name: 'Town Library' });
  await expect.element(field).toHaveAttribute('aria-activedescendant', library.element().id);
  await expect.element(library).toHaveAttribute('aria-selected', 'true');
  expect(document.activeElement).toBe(field.element());

  // Layout can move an option under the pointer without the user moving it.
  act(() => {
    hall.element().dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
  });
  await expect.element(field).toHaveAttribute('aria-activedescendant', library.element().id);

  await userEvent.hover(hall);
  await expect.element(field).toHaveAttribute('aria-activedescendant', hall.element().id);
  await userEvent.keyboard('{ArrowDown}');

  await userEvent.keyboard('{Enter}');
  await expect.element(field).toHaveValue('Town Library');
  await expect.element(field).toHaveAttribute('aria-expanded', 'false');
  await expect.element(field).not.toHaveAttribute('aria-activedescendant');

  await userEvent.keyboard('{ArrowDown}');
  await expect.element(field).toHaveAttribute('aria-expanded', 'true');
  await userEvent.keyboard('{Tab}');
  await expect.element(page.getByRole('button', { name: 'Next field' })).toHaveFocus();
  await expect.element(field).toHaveAttribute('aria-expanded', 'false');
});

it('reclaims the space of untouched profile hints and preserves the next click on blur', async () => {
  const view = render(
    <div data-action-id="users.profile.save">
      <Form />
    </div>
  );
  const hint = view.getByText('At least three characters');
  expect(hint.getBoundingClientRect().height).toBe(0);
  await page.getByRole('textbox', { name: 'Group name' }).fill('Updated');
  expect(hint.getBoundingClientRect().height).toBeGreaterThan(0);
  const control = view.getByRole('button', { name: 'Private' });
  const before = control.getBoundingClientRect().y;
  await userEvent.click(control);
  expect(control.getAttribute('aria-pressed')).toBe('true');
  expect(control.getBoundingClientRect().y).toBe(before);
  view.unmount();
});

it.each([false, true])(
  'distinguishes selected Glass choices from recessed fields (dark %s)',
  async dark => {
    const root = document.documentElement;
    const design = root.dataset.appDesign;
    const wasDark = root.classList.contains('dark');
    root.dataset.appDesign = 'glass';
    root.classList.toggle('dark', dark);
    const view = render(<VisibilitySelector value="public" onChange={vi.fn()} />);
    try {
      const shadow = (key: string) =>
        getComputedStyle(view.container.querySelector('[data-create-option="' + key + '"]')!)
          .boxShadow;
      expect(shadow('public')).not.toBe('none');
      expect(shadow('public')).not.toBe(shadow('private'));
      view.rerender(<VisibilitySelector value="private" onChange={vi.fn()} />);
      await expect.poll(() => shadow('public')).toBe(shadow('authenticated'));
      expect(shadow('private')).not.toBe(shadow('public'));
    } finally {
      view.unmount();
      root.classList.toggle('dark', wasDark);
      if (design === undefined) delete root.dataset.appDesign;
      else root.dataset.appDesign = design;
    }
  }
);
