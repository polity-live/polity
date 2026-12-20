import { render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '@/styles.css';
import { useLanguageStore } from '@/features/shared/global-state/language.store';
import { EventAgendaSettings } from '../EventAgendaSettings';

const { saveAgendaBatch } = vi.hoisted(() => ({
  saveAgendaBatch: vi.fn(() => ({ server: Promise.resolve({ type: 'success' }) })),
}));

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, 'aria-label': label }: { children: ReactNode; 'aria-label': string }) => (
    <a href="#agenda-item" aria-label={label}>
      {children}
    </a>
  ),
}));
vi.mock('@/zero/agendas/useAgendaActions', () => ({
  useAgendaActions: () => ({ saveAgendaBatch }),
}));

const eventId = '00000000-0000-4000-8000-000000000001';
const openingId = '00000000-0000-4000-8000-000000000002';
const oldId = '00000000-0000-4000-8000-000000000003';

it.each([375, 1024])('shows and saves the reordered agenda type at %i px', async width => {
  saveAgendaBatch.mockClear();
  useLanguageStore.setState({ language: 'de' });
  await page.viewport(width, 800);
  render(
    <form className="mx-auto max-w-[640px] p-4" onSubmit={event => event.preventDefault()}>
      <EventAgendaSettings
        eventId={eventId}
        canAdd
        canUpdate
        canDelete
        canReorder
        canManageVotes={false}
        agendaItems={[
          {
            id: openingId,
            title: 'Begrüßung',
            type: 'discussion',
            order_index: 1,
            duration: 30,
            updated_at: 11,
            status: 'pending',
            start_time: null,
            end_time: null,
            activated_at: null,
            completed_at: null,
          },
          {
            id: oldId,
            title: 'Alter TOP',
            type: 'discussion',
            order_index: 2,
            duration: 30,
            updated_at: 12,
            status: 'pending',
            start_time: null,
            end_time: null,
            activated_at: null,
            completed_at: null,
          },
        ]}
      />
    </form>
  );

  const addRow = page.getByRole('button', { name: 'Zeile hinzufügen' });
  expect(screen.getAllByRole('table')).toHaveLength(1);
  await page.getByRole('textbox', { name: 'Überschrift' }).nth(0).fill('Eröffnung');
  await page.getByRole('button', { name: 'Zeile 2 entfernen' }).click();
  await addRow.click();
  await page.getByRole('textbox', { name: 'Überschrift' }).nth(1).fill('Einlass');
  const type = page.getByRole('combobox', { name: 'Typ' });
  const trigger = screen.getByRole('combobox', { name: 'Typ' });
  trigger.focus();
  expect(document.activeElement).toBe(trigger);
  await userEvent.keyboard('{Enter}');
  expect(screen.getByRole('option', { name: 'Abstimmung' }).getAttribute('aria-disabled')).toBe(
    'true'
  );
  const accreditation = screen.getByRole('option', { name: 'Akkreditierung' });
  accreditation.focus();
  expect(document.activeElement).toBe(accreditation);
  await userEvent.keyboard('{Enter}');
  await expect.element(type).toHaveTextContent('Akkreditierung');
  await expect.element(type).toHaveAttribute('aria-expanded', 'false');

  const value = trigger.querySelector<HTMLElement>('[data-slot="form-control-select-value"]')!;
  expect(value.clientWidth).toBeGreaterThan(0);
  expect(value.scrollWidth).toBeLessThanOrEqual(value.clientWidth);
  expect(value.scrollHeight).toBeLessThanOrEqual(value.clientHeight);
  if (width < 640) {
    const heading = screen.getByDisplayValue('Einlass');
    expect(trigger.getBoundingClientRect().bottom).toBeLessThan(
      heading.getBoundingClientRect().top
    );
  }

  await page.getByRole('button', { name: 'Zeile 2 nach oben' }).click();
  await expect.element(type).toHaveTextContent('Akkreditierung');
  expect(
    screen
      .getAllByRole<HTMLInputElement>('textbox', { name: 'Überschrift' })
      .map(input => input.value)
  ).toEqual(['Einlass', 'Eröffnung']);
  expect(saveAgendaBatch).not.toHaveBeenCalled();
  await page.getByRole('button', { name: 'Tagesordnung speichern' }).click();

  await waitFor(() => {
    expect(saveAgendaBatch).toHaveBeenCalledExactlyOnceWith({
      event_id: eventId,
      snapshot: [
        { id: openingId, updated_at: 11 },
        { id: oldId, updated_at: 12 },
      ],
      added: [expect.objectContaining({ title: 'Einlass', type: 'accreditation' })],
      updated: [{ id: openingId, title: 'Eröffnung' }],
      deleted: [oldId],
      order: [expect.any(String), openingId],
    });
  });
});
