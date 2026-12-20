/* @vitest-environment jsdom */

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useContext, useState, type ReactNode } from 'react';
import type { Value } from 'platejs';
import { beforeEach, expect, it, vi } from 'vitest';
import { SuggestionActionsContext } from '@/features/shared/ui/kit-platejs/suggestion-callbacks-context';
import type { ResolvedSuggestion } from '@/features/shared/ui/ui-platejs/use-resolve-suggestion';
import type {
  ProtocolSuggestionDraft,
  ProtocolWorkflowAction,
} from '@/zero/event-protocols/schema';
import { ProtocolDocumentEditor } from '../ProtocolDocumentEditor';
import type { ProtocolWorkspace } from '../ProtocolWorkflow';

const mocks = vi.hoisted(() => ({
  confirm: vi.fn(),
  drafts: new Map<string, ProtocolSuggestionDraft>(),
  failures: {} as Record<string, Error>,
  retry: vi.fn(),
  stage: vi.fn(),
}));

vi.mock('@/providers/auth-provider', () => ({ useAuth: () => ({ user: { id: 'manager' } }) }));
vi.mock('@/features/shared/hooks/use-translation', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock('@/features/shared/errors', () => ({
  localizeAppError: (failure: Error) => failure.message,
  parseAppError: () => null,
}));
vi.mock('@/features/editor/ui/EditorViewShell', () => ({
  DocumentEditorSurface: ({ toolbar, children }: { toolbar: ReactNode; children: ReactNode }) => (
    <>
      {toolbar}
      {children}
    </>
  ),
}));
vi.mock('@/features/editor/ui/SuggestionViewToggle', () => ({ SuggestionViewToggle: () => null }));
vi.mock('@/features/editor/ui/VersionControl', () => ({ VersionControl: () => null }));
vi.mock('@/features/shared/ui/rich-text', () => ({ RichTextPreview: () => null }));
vi.mock('@/zero/observed-query', () => ({ useZero: () => ({ mutate: vi.fn() }) }));
vi.mock('@/zero/mutators', () => ({ mutators: { eventProtocols: { saveNote: vi.fn() } } }));
vi.mock('@/zero/mutate-with-server-check', () => ({ serverConfirmed: mocks.confirm }));
vi.mock('../useProtocolSuggestionDrafts', () => ({
  useProtocolSuggestionDrafts: () => ({
    drafts: mocks.drafts,
    failures: mocks.failures,
    retry: mocks.retry,
    stage: mocks.stage,
    saving: false,
  }),
}));
vi.mock('@/features/shared/ui/kit-platejs/plate-editor', () => ({
  PlateEditor: ({
    value,
    onChange,
    currentMode,
    onEventSuggestionConfirm,
  }: {
    value: Value;
    onChange: (value: Value) => void;
    currentMode: string;
    onEventSuggestionConfirm?: (suggestion: ResolvedSuggestion) => Promise<void>;
  }) => {
    const suggestion = { suggestionId: 'native' } as ResolvedSuggestion;
    const renderActions = useContext(SuggestionActionsContext);
    return (
      <>
        <button
          type="button"
          onClick={() =>
            onChange(
              value.map(node =>
                node.type === 'p' ? { ...node, children: [{ text: 'Updated note' }] } : node
              )
            )
          }
        >
          {currentMode}
        </button>
        {onEventSuggestionConfirm && (
          <button type="button" onClick={() => void onEventSuggestionConfirm(suggestion)}>
            Confirm draft
          </button>
        )}
        {renderActions?.(suggestion)}
      </>
    );
  },
}));

const snapshot = {
  title: 'Board meeting',
  startAt: null,
  timeZone: null,
  items: [
    {
      id: 'item',
      title: 'Budget',
      status: 'completed',
      activatedAt: null,
      completedAt: null,
      note: 'Short note',
      results: [],
    },
  ],
};
const workspace: ProtocolWorkspace = {
  manager: true,
  canEditText: true,
  documentId: 'document',
  versions: [],
  phase: 'suggestions',
  revision: 1,
  hash: 'reviewed',
  live: snapshot,
  suggestionDrafts: [],
  sectionSuggestions: {},
  frozen: null,
  frozenHash: null,
  sectionRevisions: { item: 1 },
  archived: [],
  entries: [],
  round: null,
};
const proposal: ProtocolWorkspace['entries'][number] = {
  id: 'proposal',
  agenda_item_id: 'item',
  authorId: 'author',
  author_name: 'Author',
  kind: 'suggestion',
  content: 'Proposal',
  base_section_revision: 1,
  state: 'pending',
  createdAt: 1,
  thread: { nativeId: 'native', title: 'Proposal', resolved: false, anchors: [], replies: [] },
  change: null,
  markup: null,
  canApply: true,
  isAuthor: false,
};
const copy = 'features.events.protocol';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.drafts = new Map();
  mocks.failures = {};
  mocks.confirm.mockReset().mockResolvedValue(undefined);
});

it('keeps the edit mode switch disabled while busy and switches modes with the keyboard', async () => {
  const user = userEvent.setup();
  const props = {
    eventId: 'event',
    agendaItemId: 'item',
    workspace,
    snapshot,
    canEditText: true,
    run: vi.fn(),
    refresh: vi.fn(),
  };
  const { rerender } = render(<ProtocolDocumentEditor {...props} busy />);
  const edit = screen.getByRole<HTMLButtonElement>('button', { name: `${copy}.editText` });
  expect(edit.disabled).toBe(true);
  rerender(<ProtocolDocumentEditor {...props} busy={false} />);
  edit.focus();
  expect(document.activeElement).toBe(edit);
  await user.keyboard('{Enter}');
  expect(screen.getByRole('button', { name: 'edit' })).toBeTruthy();
  expect(screen.getByRole('button', { name: `${copy}.proposeChanges` })).toBeTruthy();
});

it('retries a rejected note save and a rejected private draft with the keyboard', async () => {
  const user = userEvent.setup();
  mocks.confirm.mockRejectedValueOnce(new Error('Save failed'));
  mocks.failures = { private: new Error('Failed to store draft') };
  const refresh = vi.fn();
  render(
    <ProtocolDocumentEditor
      eventId="event"
      agendaItemId="item"
      workspace={workspace}
      snapshot={snapshot}
      canEditText
      busy={false}
      run={vi.fn()}
      refresh={refresh}
    />
  );
  const activate = async (id: string) => {
    const control = document.querySelector<HTMLButtonElement>(
      `[data-action-id="events.protocol.editor.retry.${id}"]`
    )!;
    control.focus();
    expect(document.activeElement).toBe(control);
    await user.keyboard('{Enter}');
  };
  await activate('private-drafts');
  expect(mocks.retry.mock.calls.map(([id]) => id)).toEqual(['private']);
  fireEvent.click(screen.getByRole('button', { name: `${copy}.editText` }));
  fireEvent.click(screen.getByRole('button', { name: 'edit' }));
  await waitFor(() => expect(mocks.confirm).toHaveBeenCalledOnce());
  await screen.findByText('Save failed', { exact: false });
  await activate('note');
  expect(refresh).toHaveBeenCalledOnce();
  await waitFor(() => expect(mocks.confirm).toHaveBeenCalledTimes(2));
});

it('can discard a private draft requiring review and disables discard while busy', async () => {
  const user = userEvent.setup();
  const privateDraft = {
    nativeId: 'private',
    agendaItemId: 'item',
    sectionRevision: 0,
    markup: 'Previous draft',
    title: 'Private draft',
    updatedAt: 1,
  };
  mocks.drafts.set('private', privateDraft);
  const props = {
    eventId: 'event',
    agendaItemId: 'item',
    workspace,
    snapshot,
    run: vi.fn(),
    refresh: vi.fn(),
  };
  const { rerender } = render(<ProtocolDocumentEditor {...props} busy />);
  fireEvent.click(
    screen.getByText('Private draft · Budget · features.events.protocol.needsReview')
  );
  const cancel = screen.getByRole<HTMLButtonElement>('button', { name: 'common.actions.cancel' });
  expect(cancel.disabled).toBe(true);
  rerender(<ProtocolDocumentEditor {...props} busy={false} />);
  cancel.focus();
  expect(document.activeElement).toBe(cancel);
  await user.keyboard('{Enter}');
  expect(mocks.stage).toHaveBeenCalledExactlyOnceWith({ ...privateDraft, markup: null });
});

it('shows the failed confirmation and then the stale-draft notice after the section changes', async () => {
  mocks.drafts.set('native', {
    nativeId: 'native',
    agendaItemId: 'item',
    sectionRevision: 1,
    markup: 'Proposed note',
    updatedAt: 1,
  });
  const props = {
    eventId: 'event',
    agendaItemId: 'item',
    snapshot,
    busy: false,
    run: vi.fn().mockResolvedValue(false),
    refresh: vi.fn(),
  };
  const { rerender } = render(<ProtocolDocumentEditor {...props} workspace={workspace} />);
  fireEvent.click(screen.getByRole('button', { name: 'Confirm draft' }));
  expect((await screen.findByRole('alert')).textContent).toBe(`${copy}.confirmSuggestionFailed`);
  expect(props.refresh).toHaveBeenCalledOnce();
  rerender(
    <ProtocolDocumentEditor
      {...props}
      workspace={{ ...workspace, sectionRevisions: { item: 2 } }}
    />
  );
  expect(screen.getByRole('alert').textContent).toBe('common.appErrors.event_protocol_stale');
});

it.each([
  ['start.proposal-vote', true, 'startProposalVote'],
  ['withdraw.proposal', true, 'withdraw'],
  ['withdraw.stale-proposal', false, 'withdraw'],
] as const)(
  'blocks repeat requests during %s and lets the manager try again',
  async (id, canApply, action) => {
    let settle: (success: boolean) => void = () => undefined;
    const run = vi
      .fn()
      .mockReturnValueOnce(new Promise<boolean>(resolve => (settle = resolve)))
      .mockResolvedValue(true);
    function Editor({ manager }: { manager: boolean }) {
      const [busy, setBusy] = useState(false);
      return (
        <ProtocolDocumentEditor
          eventId="event"
          agendaItemId="item"
          snapshot={snapshot}
          workspace={{ ...workspace, manager, entries: [{ ...proposal, canApply }] }}
          refresh={vi.fn()}
          busy={busy}
          run={async (input: ProtocolWorkflowAction) => {
            setBusy(true);
            try {
              return await run(input);
            } finally {
              setBusy(false);
            }
          }}
        />
      );
    }
    const { rerender } = render(<Editor manager={false} />);
    const button = () =>
      document.querySelector<HTMLButtonElement>(`[data-action-id="events.protocol.editor.${id}"]`);
    expect(button()).toBeNull();
    rerender(<Editor manager />);
    const summary = button()?.closest('details')?.querySelector('summary');
    if (summary) fireEvent.click(summary);
    fireEvent.click(button()!);
    expect(button()?.disabled).toBe(true);
    fireEvent.click(button()!);
    expect(run).toHaveBeenCalledExactlyOnceWith({ action, entryId: proposal.id });
    settle(false);
    await waitFor(() => expect(button()?.disabled).toBe(false));
    fireEvent.click(button()!);
    await waitFor(() => expect(button()?.disabled).toBe(false));
    expect(run).toHaveBeenCalledTimes(2);
  }
);
