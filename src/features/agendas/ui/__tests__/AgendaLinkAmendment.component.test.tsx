/* @vitest-environment jsdom */

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { AgendaLinkAmendment } from '../AgendaLinkAmendment';

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  link: vi.fn(),
  confirm: vi.fn(),
  success: vi.fn(),
}));

vi.mock('@/features/shared/hooks/use-translation', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock('@/features/shared/errors', () => ({
  localizeAppError: () => 'Could not link amendment',
}));
vi.mock('@/features/shared/ui/ui/sonner', () => ({ toast: { success: mocks.success } }));
vi.mock('@/zero/agendas/useAgendaActions', () => ({
  useAgendaActions: () => ({ linkAgendaAmendment: mocks.link }),
}));
vi.mock('@/zero/events/useEventState', () => ({ useAllAmendments: mocks.list }));
vi.mock('@/zero/mutate-with-server-check', () => ({ serverConfirmed: mocks.confirm }));
vi.mock('@/features/shared/ui/typeahead', () => ({
  TypeaheadSearch: ({
    items,
    onChange,
  }: {
    items: { id: string; label: string }[];
    onChange: (item: { id: string; label: string }) => void;
  }) =>
    items.map(item => (
      <button key={item.id} onClick={() => onChange(item)}>
        {item.label}
      </button>
    )),
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.list.mockReturnValue({ amendments: [{ id: 'amendment', title: 'Reviewed amendment' }] });
});

it('opens and cancels the amendment picker with the keyboard', async () => {
  const user = userEvent.setup();
  render(<AgendaLinkAmendment agendaItemId="agenda-item" />);

  const open = screen.getByRole('button', { name: 'features.events.agendaBatch.linkAmendment' });
  expect(mocks.list).toHaveBeenLastCalledWith(false);
  await user.tab();
  expect(document.activeElement).toBe(open);
  await user.keyboard('{Enter}');
  expect(mocks.list).toHaveBeenLastCalledWith(true);
  expect(screen.getByRole('button', { name: 'Reviewed amendment' })).toBeTruthy();

  const cancel = screen.getByRole('button', { name: 'features.events.cancelLabel' });
  cancel.focus();
  expect(document.activeElement).toBe(cancel);
  await user.keyboard('{Enter}');
  expect(mocks.list).toHaveBeenLastCalledWith(false);
  expect(screen.queryByRole('button', { name: 'Reviewed amendment' })).toBeNull();
  expect(mocks.link).not.toHaveBeenCalled();
});

it('keeps the amendment selected after a failed link and closes after confirmation', async () => {
  const pending = { server: 'pending' };
  mocks.link.mockReturnValue(pending);
  mocks.confirm.mockRejectedValueOnce(new Error('Rejected'));
  let resolveSave: () => void = () => undefined;
  mocks.confirm.mockImplementationOnce(() => new Promise<void>(resolve => (resolveSave = resolve)));
  render(<AgendaLinkAmendment agendaItemId="agenda-item" />);

  const link = () =>
    screen.getByRole('button', { name: 'features.events.agendaBatch.linkAmendment' });
  expect(mocks.list).toHaveBeenLastCalledWith(false);
  fireEvent.click(link());
  expect(mocks.list).toHaveBeenLastCalledWith(true);
  expect((link() as HTMLButtonElement).disabled).toBe(true);

  fireEvent.click(screen.getByRole('button', { name: 'Reviewed amendment' }));
  fireEvent.click(link());
  expect((await screen.findByRole('alert')).textContent).toBe('Could not link amendment');
  expect(mocks.link).toHaveBeenCalledExactlyOnceWith({
    agenda_item_id: 'agenda-item',
    amendment_id: 'amendment',
  });
  expect(mocks.confirm).toHaveBeenCalledExactlyOnceWith(pending);
  expect(mocks.success).not.toHaveBeenCalled();

  fireEvent.click(link());
  expect(
    screen.getByRole<HTMLButtonElement>('button', { name: 'features.events.editPage.saving' })
      .disabled
  ).toBe(true);
  expect(
    screen.getByRole<HTMLButtonElement>('button', { name: 'features.events.cancelLabel' }).disabled
  ).toBe(true);
  resolveSave();
  await waitFor(() => expect(mocks.success).toHaveBeenCalledOnce());
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Reviewed amendment' })).toBeNull();
});

it('keeps the picker open when linking is denied', async () => {
  mocks.confirm.mockRejectedValueOnce(new Error('Permission denied'));
  render(<AgendaLinkAmendment agendaItemId="agenda-item" />);

  const link = () =>
    screen.getByRole('button', { name: 'features.events.agendaBatch.linkAmendment' });
  fireEvent.click(link());
  fireEvent.click(screen.getByRole('button', { name: 'Reviewed amendment' }));
  fireEvent.click(link());

  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Reviewed amendment' })).toBeTruthy();
  expect(mocks.success).not.toHaveBeenCalled();
});
