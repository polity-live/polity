/* @vitest-environment jsdom */

import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { AgendaBatchEditor } from '../AgendaBatchEditor';
import { createAgendaBatchDraft, type AgendaBatchDraft } from '../../logic/agendaBatchDraft';

vi.mock('@/features/shared/hooks/use-translation', () => ({
  useTranslation: () => ({
    t: (key: string, values?: { position?: number }) =>
      [key.split('.').at(-1), values?.position].filter(Boolean).join(' '),
    language: 'en',
  }),
}));

function Editor({
  initialRows = [],
  disabled,
}: {
  initialRows?: AgendaBatchDraft[];
  disabled?: boolean;
}) {
  const [rows, setRows] = useState(initialRows);
  return (
    <AgendaBatchEditor
      rows={rows}
      disabled={disabled}
      onChange={setRows}
      onAdd={() => setRows([...rows, createAgendaBatchDraft()])}
    />
  );
}

describe('AgendaBatchEditor', () => {
  it('adds a row with the default type', async () => {
    const user = userEvent.setup();
    render(<Editor />);
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'addRow' }));
    await user.keyboard('{Enter}');
    expect(screen.getByRole('combobox', { name: 'type' }).textContent).toBe('discussion');
    expect(screen.queryByRole('button', { name: 'paste' })).toBeNull();
  });

  it('preserves the type and duration when a row is moved with drag and keyboard controls', async () => {
    const user = userEvent.setup();
    const initialRows = [
      { ...createAgendaBatchDraft('Budget'), type: 'vote' as const },
      createAgendaBatchDraft('Updates'),
      createAgendaBatchDraft('Closing'),
    ];
    render(<Editor initialRows={initialRows} />);

    const table = screen.getByRole<HTMLTableElement>('table');
    const rows = () => within(table.tBodies[0]).getAllByRole('row');
    const first = rows()[0];
    fireEvent.change(within(first).getByRole('spinbutton', { name: 'duration' }), {
      target: { value: '45' },
    });
    const dataTransfer = { setData: vi.fn(), setDragImage: vi.fn() };
    fireEvent.dragStart(within(first).getByTitle('drag 1'), { dataTransfer });
    fireEvent.dragOver(rows()[2], { dataTransfer });
    expect(rows()[2].getAttribute('data-drop-side')).toBe('after');
    fireEvent.drop(rows()[2], { dataTransfer });

    const movedRow = rows()[2];
    expect(within(movedRow).getByDisplayValue('Budget')).toBeTruthy();
    expect(within(movedRow).getByDisplayValue('45')).toBeTruthy();
    expect(within(movedRow).getByRole('combobox', { name: 'type' }).textContent).toBe('vote');
    const up = within(movedRow).getByRole('button', { name: 'moveUp 3' });
    up.focus();
    expect(document.activeElement).toBe(up);
    await user.keyboard('{Enter}');
    expect(within(rows()[1]).getByDisplayValue('Budget')).toBeTruthy();
    expect(within(rows()[1]).getByRole('combobox', { name: 'type' }).textContent).toBe('vote');
    const down = within(rows()[1]).getByRole('button', { name: 'moveDown 2' });
    down.focus();
    expect(document.activeElement).toBe(down);
    await user.keyboard('{Enter}');
    expect(within(rows()[2]).getByDisplayValue('Budget')).toBeTruthy();
    const remove = within(rows()[2]).getByRole('button', { name: 'remove 3' });
    remove.focus();
    expect(document.activeElement).toBe(remove);
    await user.keyboard('{Enter}');
    expect(screen.queryByDisplayValue('Budget')).toBeNull();
  });

  it('disables row editing and reordering while the agenda is being saved', () => {
    render(<Editor initialRows={[createAgendaBatchDraft('Budget')]} disabled />);

    expect(screen.getByRole<HTMLButtonElement>('combobox', { name: 'type' }).disabled).toBe(true);
    for (const name of ['addRow', 'moveUp 1', 'moveDown 1', 'remove 1']) {
      expect(screen.getByRole<HTMLButtonElement>('button', { name }).disabled).toBe(true);
    }
  });
});
