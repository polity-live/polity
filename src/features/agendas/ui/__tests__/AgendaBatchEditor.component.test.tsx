/* @vitest-environment jsdom */

import { fireEvent, render, screen, within } from '@testing-library/react';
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

function Editor({ initialRows = [] }: { initialRows?: AgendaBatchDraft[] }) {
  const [rows, setRows] = useState(initialRows);
  return (
    <AgendaBatchEditor
      rows={rows}
      onChange={setRows}
      onAdd={() => setRows([...rows, createAgendaBatchDraft()])}
    />
  );
}

describe('AgendaBatchEditor', () => {
  it('adds a row with the default type', () => {
    render(<Editor />);
    fireEvent.click(screen.getByRole('button', { name: 'addRow' }));
    expect(screen.getByRole('combobox', { name: 'type' }).textContent).toBe('discussion');
    expect(screen.queryByRole('button', { name: 'paste' })).toBeNull();
  });

  it('preserves the type and duration when a row is moved with drag and keyboard controls', () => {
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
    fireEvent.click(within(movedRow).getByRole('button', { name: 'moveUp 3' }));
    expect(within(rows()[1]).getByDisplayValue('Budget')).toBeTruthy();
    expect(within(rows()[1]).getByRole('combobox', { name: 'type' }).textContent).toBe('vote');
  });
});
