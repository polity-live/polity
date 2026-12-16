import { render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';

import '@/styles.css';
import { translate } from '@/features/shared/hooks/use-translation';
import { EditElectionVoteDialog } from '../EditElectionVoteDialog';

vi.mock('@/zero/agendas/useAgendaActions', () => ({ useAgendaActions: () => ({}) }));
vi.mock('@/zero/elections/useElectionActions', () => ({ useElectionActions: () => ({}) }));
vi.mock('@/zero/votes/useVoteActions', () => ({ useVoteActions: () => ({}) }));

it('returns keyboard focus to the opener when the edit dialog closes', async () => {
  function AgendaEditor() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          Edit agenda item
        </button>
        <EditElectionVoteDialog
          open={open}
          onOpenChange={setOpen}
          agendaItemType="discussion"
          agendaItemTitle="Budget discussion"
        />
      </>
    );
  }

  render(<AgendaEditor />);
  const opener = screen.getByRole('button', { name: 'Edit agenda item' });
  opener.focus();
  await userEvent.keyboard('{Enter}');
  const title = screen.getByDisplayValue('Budget discussion');
  await waitFor(() => expect(document.activeElement).toBe(title));
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(document.activeElement).toBe(opener));
});

it.each([
  { width: 1024, height: 480 },
  { width: 375, height: 600 },
])('keeps both edit actions reachable at $width × $height', async ({ width, height }) => {
  await page.viewport(width, height);
  const choices = Array.from({ length: 20 }, (_, index) => ({
    id: `choice-${index}`,
    label: `Choice ${index + 1}`,
    order_index: index,
  }));
  render(
    <EditElectionVoteDialog
      open
      onOpenChange={vi.fn()}
      agendaItemId="agenda-item"
      agendaItemType="vote"
      agendaItemTitle="Budget vote"
      vote={{ id: 'vote', closing_type: 'time' }}
      choices={choices}
    />
  );

  const dialog = screen.getByRole('dialog');
  const body = dialog.querySelector<HTMLElement>('[data-slot="agenda-dialog-body"]')!;
  const lastField = screen.getByPlaceholderText(translate('features.events.agenda.newChoice'));
  const actions = [
    screen.getByRole('button', { name: translate('common.actions.cancel') }),
    screen.getByRole('button', { name: translate('common.actions.save') }),
  ];

  function expectActionsReachable() {
    for (const action of actions) {
      const { top, bottom, left, right, x, y, width, height } = action.getBoundingClientRect();
      expect(top).toBeGreaterThanOrEqual(0);
      expect(bottom).toBeLessThanOrEqual(window.innerHeight);
      expect(left).toBeGreaterThanOrEqual(0);
      expect(right).toBeLessThanOrEqual(window.innerWidth);
      expect(action.contains(document.elementFromPoint(x + width / 2, y + height / 2))).toBe(true);
    }
  }

  await waitFor(() => {
    expect(body.clientHeight).toBeGreaterThan(0);
    expect(body.scrollHeight).toBeGreaterThan(body.clientHeight);
    expect(body.scrollTop).toBe(0);
    expect(lastField.getBoundingClientRect().top).toBeGreaterThan(
      body.getBoundingClientRect().bottom
    );
    expectActionsReachable();
  });
  const initialActionPositions = actions.map(action => action.getBoundingClientRect().top);

  body.scrollTop = body.scrollHeight;
  expect(body.scrollTop).toBeGreaterThan(0);
  expect(lastField.getBoundingClientRect().bottom).toBeLessThanOrEqual(
    body.getBoundingClientRect().bottom
  );
  expectActionsReachable();
  expect(actions.map(action => action.getBoundingClientRect().top)).toEqual(initialActionPositions);
});
