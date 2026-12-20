/* @vitest-environment jsdom */

import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { EventAgendaSettings } from '../EventAgendaSettings';

const { append, confirm } = vi.hoisted(() => ({ append: vi.fn(), confirm: vi.fn() }));

vi.mock('@tanstack/react-router', () => ({ Link: 'a' }));
vi.mock('@/zero/agendas/useAgendaActions', () => ({
  useAgendaActions: () => ({ saveAgendaBatch: append }),
}));
vi.mock('@/zero/mutate-with-server-check', () => ({ serverConfirmed: confirm }));
vi.mock('@/features/shared/errors', () => ({
  localizeAppError: () => 'Save failed',
  parseAppError: () => null,
}));
vi.mock('@/features/shared/ui/ui/sonner', () => ({ toast: { success: vi.fn() } }));
vi.mock('@/features/shared/hooks/use-translation', () => ({
  useTranslation: () => ({ t: (key: string) => key.split('.').at(-1), language: 'en' }),
}));

const eventId = '00000000-0000-4000-8000-000000000001';
const permissions = {
  canAdd: true,
  canUpdate: true,
  canDelete: true,
  canReorder: true,
  canManageVotes: true,
};

function existingItem(id: number, title: string) {
  return {
    id: '00000000-0000-4000-8000-00000000000' + id,
    title,
    type: 'discussion',
    duration: 30,
    order_index: id,
    updated_at: 123,
    status: 'pending',
    start_time: null,
    end_time: null,
    activated_at: null,
    completed_at: null,
  };
}

describe('EventAgendaSettings', () => {
  it('keeps unsaved rows on rejection and reuses their IDs for a retry', async () => {
    confirm.mockRejectedValueOnce(new Error('Save failed')).mockResolvedValueOnce(undefined);
    render(<EventAgendaSettings eventId={eventId} agendaItems={[]} {...permissions} />);

    fireEvent.click(screen.getByRole('button', { name: 'addRow' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'heading' }), {
      target: { value: 'Budget' },
    });
    fireEvent.change(screen.getByRole('spinbutton', { name: 'duration' }), {
      target: { value: '45' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'saveChanges' }));

    expect((await screen.findByRole('alert')).textContent).toBe('Save failed');
    expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'heading' }).value).toBe('Budget');
    expect(screen.getByRole<HTMLInputElement>('spinbutton', { name: 'duration' }).value).toBe('45');
    fireEvent.click(screen.getByRole('button', { name: 'saveChanges' }));

    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'heading' })).toBeNull());
    expect(append).toHaveBeenCalledTimes(2);
    expect(append.mock.calls[0]).toEqual(append.mock.calls[1]);
  });

  it('stages renaming, deleting and inserting in one table until Save', async () => {
    append.mockClear();
    confirm.mockResolvedValue(undefined);
    const opening = existingItem(2, 'Opening');
    const old = existingItem(3, 'Old item');
    render(<EventAgendaSettings eventId={eventId} agendaItems={[old, opening]} {...permissions} />);

    expect(screen.getAllByRole('table')).toHaveLength(1);
    expect(screen.queryByRole('heading', { name: 'existing' })).toBeNull();
    fireEvent.change(screen.getByDisplayValue('Opening'), { target: { value: 'Welcome' } });
    const oldRow = screen.getByDisplayValue('Old item').closest('tr')!;
    fireEvent.click(within(oldRow).getByRole('button', { name: 'remove' }));
    expect(screen.queryByDisplayValue('Old item')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'addRow' }));
    const newTitle = screen.getAllByRole('textbox', { name: 'heading' })[1];
    fireEvent.change(newTitle, { target: { value: 'Budget' } });
    fireEvent.click(within(newTitle.closest('tr')!).getByRole('button', { name: 'moveUp' }));
    expect(append).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'saveChanges' }));
    await waitFor(() => expect(append).toHaveBeenCalledTimes(1));
    const [payload] = append.mock.calls[0];
    expect(payload.snapshot.map((row: { id: string }) => row.id)).toEqual([opening.id, old.id]);
    expect(payload.updated).toEqual([{ id: opening.id, title: 'Welcome' }]);
    expect(payload.deleted).toEqual([old.id]);
    expect(payload.added).toEqual([expect.objectContaining({ title: 'Budget' })]);
    expect(payload.order).toEqual([payload.added[0].id, opening.id]);
  });

  it('disables discard while saving and discards a rejected draft with the keyboard', async () => {
    const user = userEvent.setup();
    let rejectSave: (error: Error) => void = () => undefined;
    confirm.mockReturnValueOnce(new Promise((_, reject) => (rejectSave = reject)));
    render(
      <EventAgendaSettings
        eventId={eventId}
        agendaItems={[existingItem(2, 'Opening')]}
        {...permissions}
      />
    );
    const save = screen.getByRole<HTMLButtonElement>('button', { name: 'saveChanges' });
    expect(save.disabled).toBe(true);
    expect(screen.queryByRole('button', { name: 'discard' })).toBeNull();
    fireEvent.change(screen.getByDisplayValue('Opening'), { target: { value: 'Temporary title' } });
    const discard = screen.getByRole<HTMLButtonElement>('button', { name: 'discard' });

    fireEvent.click(save);
    expect(save.disabled).toBe(true);
    expect(discard.disabled).toBe(true);
    rejectSave(new Error('Permission denied'));
    expect(await screen.findByRole('alert')).toBeTruthy();

    discard.focus();
    expect(document.activeElement).toBe(discard);
    await user.keyboard('{Enter}');
    expect(screen.getByDisplayValue('Opening')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('withholds agenda changes from a viewer without management rights', () => {
    render(
      <EventAgendaSettings
        eventId={eventId}
        agendaItems={[existingItem(2, 'Opening')]}
        canAdd={false}
        canUpdate={false}
        canDelete={false}
        canReorder={false}
        canManageVotes={false}
      />
    );
    expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'heading' }).disabled).toBe(true);
    expect(screen.queryByRole('button', { name: 'saveChanges' })).toBeNull();
  });
});
