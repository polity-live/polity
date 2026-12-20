/* @vitest-environment jsdom */

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';
import { ProtocolBallot, type ProtocolWorkspace } from '../ProtocolWorkflow';

vi.mock('@/providers/auth-provider', () => ({ useAuth: () => ({ user: { id: 'manager' } }) }));
vi.mock('@/features/shared/hooks/use-translation', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock('@/zero/voting-password', () => ({
  useVotingPasswordState: () => ({ hasVotingPassword: false, isLoading: false }),
  useVotingPasswordActions: () => ({ verifyVotingPassword: vi.fn() }),
}));

const workspace: ProtocolWorkspace = {
  manager: true,
  canEditText: false,
  documentId: 'protocol',
  versions: [],
  phase: 'final_vote',
  revision: 1,
  hash: 'reviewed',
  live: { title: 'Meeting', items: [], startAt: null, timeZone: null },
  suggestionDrafts: [],
  sectionSuggestions: {},
  frozen: null,
  frozenHash: null,
  sectionRevisions: {},
  archived: [],
  entries: [],
  round: {
    id: 'round',
    entryId: null,
    open: true,
    result: null,
    canVote: true,
    hasVoted: false,
    offlineLimit: 3,
    offlineTally: { yes: 0, no: 0, abstain: 0 },
  },
};

const actions = {
  cast: 'features.events.protocol.choices.yes',
  tally: 'common.actions.save',
  close: 'features.events.protocol.closeVote',
};

it('preserves the choices after a rejected vote and lets the voter retry', async () => {
  const run = vi.fn().mockResolvedValue(false);
  let settle: (success: boolean) => void = () => undefined;
  run.mockReturnValueOnce(new Promise<boolean>(resolve => (settle = resolve)));
  render(<ProtocolBallot workspace={workspace} busy={false} run={run} />);
  const choice = screen.getByRole<HTMLButtonElement>('button', { name: actions.cast });

  expect(choice.disabled).toBe(false);
  fireEvent.click(choice);
  expect(choice.disabled).toBe(true);
  fireEvent.click(choice);
  expect(run).toHaveBeenCalledExactlyOnceWith({ action: 'cast', roundId: 'round', choice: 'yes' });
  settle(false);
  await waitFor(() => expect(choice.disabled).toBe(false));
  run.mockResolvedValueOnce(true);
  fireEvent.click(choice);
  await waitFor(() => expect(choice.disabled).toBe(false));
  expect(run).toHaveBeenCalledTimes(2);
});

it.each([
  ['tally', { action: 'offlineTally', roundId: 'round', yes: 2, no: 0, abstain: 0 }],
  ['close', { action: 'close', roundId: 'round' }],
] as const)(
  'blocks repeat requests during %s and lets the manager retry',
  async (control, payload) => {
    const run = vi.fn();
    function Ballot() {
      const [busy, setBusy] = useState(false);
      return (
        <ProtocolBallot
          workspace={workspace}
          busy={busy}
          run={async action => {
            setBusy(true);
            try {
              return await run(action);
            } finally {
              setBusy(false);
            }
          }}
        />
      );
    }
    let settle: (success: boolean) => void = () => undefined;
    run
      .mockReturnValueOnce(new Promise<boolean>(resolve => (settle = resolve)))
      .mockResolvedValue(true);
    render(<Ballot />);
    const button = screen.getByRole<HTMLButtonElement>('button', { name: actions[control] });
    fireEvent.change(screen.getByRole('spinbutton', { name: actions.cast }), {
      target: { value: '2' },
    });
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    expect(button.disabled).toBe(true);
    fireEvent.click(button);
    expect(run).toHaveBeenCalledExactlyOnceWith(payload);
    settle(false);
    await waitFor(() => expect(button.disabled).toBe(false));
    fireEvent.click(button);
    await waitFor(() => expect(button.disabled).toBe(false));
    expect(run.mock.calls).toEqual([[payload], [payload]]);
  }
);

it('keeps ballot controls hidden from a viewer without voting or management rights', () => {
  const restricted = {
    ...workspace,
    manager: false,
    round: { ...workspace.round!, canVote: false, offlineLimit: 0, offlineTally: null },
  };
  render(<ProtocolBallot workspace={restricted} busy={false} run={vi.fn()} />);
  for (const name of Object.values(actions)) {
    expect(screen.queryByRole('button', { name })).toBeNull();
  }
});
