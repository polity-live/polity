// @vitest-environment jsdom
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { encodeAppError } from '@/features/shared/errors';
import { AgendaProtocolNote } from '../AgendaProtocolNote';
import { EventProtocolPage } from '../EventProtocolPage';
import { EventProtocolReport } from '../EventProtocolReport';
import type { ProtocolSnapshot, ProtocolSuggestionDraft } from '@/zero/event-protocols/schema';
import { useProtocolSuggestionDrafts } from '../useProtocolSuggestionDrafts';

const mocks = vi.hoisted(() => ({
  rows: new Map<string, unknown>(),
  mutate: vi.fn(),
  preview: vi.fn(),
  action: vi.fn(),
  saveDraft: vi.fn(),
  onUnsavedChange: undefined as ((unsaved: boolean) => void) | undefined,
  participant: false,
  queryState: 'complete',
  auth: { session: null as { access_token: string } | null, loading: false },
}));

vi.mock('@tanstack/react-router', () => ({
  Link: ({
    children,
    to,
    params,
  }: {
    children: ReactNode;
    to: string;
    params: Record<string, string>;
  }) => <a href={to.replace(/\$(\w+)/g, (_, key) => params[key])}>{children}</a>,
}));
vi.mock('@/features/auth/ui/AccessDenied', () => ({
  AccessDenied: () => <div>Access denied</div>,
}));
vi.mock('@/features/shared/ui/form/DescriptionEditor', () => ({
  DescriptionEditor: ({
    label,
    value,
    disabled,
    onChange,
  }: {
    label: string;
    value?: string;
    disabled?: boolean;
    onChange: (value: string) => void;
  }) => (
    <textarea
      aria-label={label}
      value={value ?? ''}
      disabled={disabled}
      onChange={event => onChange(event.target.value)}
    />
  ),
}));
vi.mock('@/features/shared/ui/rich-text', () => ({
  RichTextPreview: ({ content }: { content: string | null }) => <p>{content}</p>,
}));
vi.mock('@/server/event-protocol-preview', () => ({
  eventProtocolWorkspaceFn: mocks.preview,
  eventProtocolActionFn: mocks.action,
  eventProtocolSuggestionDraftFn: mocks.saveDraft,
}));
vi.mock('../ProtocolWorkflow', () => ({
  ProtocolSectionReview: () => null,
  ProtocolBallot: () => null,
}));
vi.mock('../ProtocolDocumentEditor', () => ({
  ProtocolDocumentEditor: ({
    toolbar,
    snapshot,
    agendaItemId,
    canEditText,
    onUnsavedChange,
  }: {
    toolbar: ReactNode;
    snapshot: ProtocolSnapshot;
    agendaItemId?: string;
    canEditText?: boolean;
    onUnsavedChange?: (unsaved: boolean) => void;
  }) => {
    mocks.onUnsavedChange = onUnsavedChange;
    return (
      <div data-testid="protocol-editor" data-can-edit-text={canEditText}>
        {toolbar}
        <h2>{snapshot.title}</h2>
        {snapshot.items
          .filter(item => !agendaItemId || item.id === agendaItemId)
          .map((item, index) => (
            <div key={item.id}>
              <a href={`/event/${eventId}/agenda/${item.id}`}>
                {index + 1}. {item.title}
              </a>
              <p>{String(item.note ?? '')}</p>
            </div>
          ))}
      </div>
    );
  },
}));
vi.mock('@/providers/auth-provider', () => ({ useAuth: () => mocks.auth }));
vi.mock('@/zero/observed-query', () => ({
  useZero: () => ({ mutate: mocks.mutate }),
  useQuery: (name: string) => [mocks.rows.get(name), { type: mocks.queryState }],
}));
vi.mock('@/zero/queries', () => ({
  queries: {
    eventProtocols: {
      managerAccess: () => 'managerAccess',
      minutesAccess: () => 'minutesAccess',
      draft: () => 'draft',
      workspaceState: () => 'workspaceState',
      agenda: () => 'agenda',
      note: () => 'note',
      latestPublished: ({ version }: { version?: number }) =>
        version === undefined ? 'latestPublished' : `publishedVersion.${version}`,
    },
  },
}));
vi.mock('@/zero/mutators', () => ({
  mutators: {
    eventProtocols: {
      createDraft: (args: object) => ({ name: 'createDraft', ...args }),
      saveNote: (args: object) => ({ name: 'saveNote', ...args }),
      publish: (args: object) => ({ name: 'publish', ...args }),
    },
  },
}));
vi.mock('@/zero/rbac', () => ({
  usePermissions: () => ({ isParticipant: () => mocks.participant, isLoading: false }),
}));

const eventId = 'c0d0f391-4414-4798-bf3a-fdea79d24d13';
const itemId = 'f07bc824-ce69-438c-a818-11eadebbb95d';
const snapshot = {
  title: 'Board meeting',
  startAt: null,
  timeZone: null,
  items: [
    {
      id: itemId,
      title: 'Budget',
      status: 'completed',
      activatedAt: null,
      completedAt: null,
      note: 'Short note',
      results: [],
    },
  ],
};
function workspace(phase = 'suggestions', live = snapshot) {
  const approved = phase === 'approved';
  return {
    manager: true,
    phase,
    revision: 1,
    hash: 'a'.repeat(64),
    frozenHash: approved ? 'a'.repeat(64) : null,
    frozen: approved ? snapshot : null,
    live,
    archived: [],
    entries: [],
    sectionRevisions: {},
    round: null,
  };
}

beforeEach(() => {
  mocks.rows.clear();
  mocks.participant = false;
  mocks.queryState = 'complete';
  mocks.auth.session = { access_token: 'organizer-session' };
  mocks.auth.loading = false;
  mocks.mutate.mockReset().mockReturnValue({ server: Promise.resolve({ type: 'success' }) });
  mocks.preview.mockReset().mockResolvedValue(workspace());
  mocks.action.mockReset().mockResolvedValue(undefined);
  mocks.saveDraft.mockReset();
  mocks.onUnsavedChange = undefined;
  sessionStorage.clear();
});

it('gives a minutes editor the draft and keeps direct editing scoped to their assigned right', async () => {
  mocks.rows.set('minutesAccess', { id: eventId });
  mocks.mutate.mockImplementation((args: { name: string }) => {
    if (args.name === 'createDraft')
      mocks.rows.set('workspaceState', { phase: 'draft', draft_revision: 0 });
    return { server: Promise.resolve({ type: 'success' }) };
  });
  mocks.preview.mockResolvedValue({ ...workspace('draft'), manager: false, canEditText: true });
  const { rerender } = render(<EventProtocolPage eventId={eventId} />);
  const editor = await screen.findByTestId('protocol-editor');
  expect(editor.getAttribute('data-can-edit-text')).toBe('true');
  expect(mocks.mutate).toHaveBeenCalledWith({ name: 'createDraft', eventId });
  expect(screen.queryByRole('button', { name: /Open suggestions|Vorschläge öffnen/ })).toBeNull();

  mocks.rows.set('workspaceState', { phase: 'suggestions', draft_revision: 0 });
  mocks.preview.mockResolvedValue({
    ...workspace('suggestions'),
    manager: false,
    canEditText: true,
  });
  rerender(<EventProtocolPage eventId={eventId} />);
  await waitFor(() => expect(editor.getAttribute('data-can-edit-text')).toBe('true'));
  mocks.rows.delete('minutesAccess');
  rerender(<EventProtocolPage eventId={eventId} />);
  expect(editor.getAttribute('data-can-edit-text')).toBe('false');
});

it('lets the organizer create, preview, and publish the reviewed draft', async () => {
  mocks.rows.set('managerAccess', { id: eventId });
  mocks.mutate.mockImplementation((args: { name: string }) => {
    if (args.name === 'createDraft') mocks.rows.set('workspaceState', { draft_revision: 1 });
    return { server: Promise.resolve({ type: 'success' }) };
  });
  mocks.preview.mockResolvedValue(workspace('approved'));
  render(<EventProtocolPage eventId={eventId} />);

  expect(await screen.findByText('Short note')).toBeTruthy();
  expect(screen.getByRole('link', { name: '1. Budget' }).getAttribute('href')).toBe(
    `/event/${eventId}/agenda/${itemId}`
  );
  expect(mocks.mutate).toHaveBeenCalledWith({ name: 'createDraft', eventId });
  expect(mocks.preview).toHaveBeenCalledWith({
    data: { eventId },
    headers: { Authorization: 'Bearer organizer-session' },
  });

  fireEvent.click(screen.getByRole('button', { name: /Publish minutes|Protokoll freigeben/ }));
  await waitFor(() =>
    expect(mocks.mutate).toHaveBeenLastCalledWith({
      name: 'publish',
      eventId,
      revision: 1,
      previewHash: 'a'.repeat(64),
      requestId: expect.any(String),
    })
  );
  expect(await screen.findByRole('status')).toBeTruthy();
});

it('reviews the saved agenda note and sends the current token when refreshing the preview', async () => {
  mocks.rows.set('managerAccess', { id: eventId });
  let savedNote = '';
  mocks.mutate.mockImplementation((args: { content: string }) => {
    mocks.rows.set('draft', { draft_revision: 1, phase: 'draft' });
    mocks.rows.set('workspaceState', { draft_revision: 1 });
    savedNote = args.content;
    return { server: Promise.resolve({ type: 'success' }) };
  });
  mocks.preview.mockImplementation(async ({ headers }: { headers: { Authorization: string } }) => {
    if (headers?.Authorization !== `Bearer ${mocks.auth.session?.access_token}`) {
      throw new Error(encodeAppError('permission_denied'));
    }
    return workspace('suggestions', {
      ...snapshot,
      items: [{ ...snapshot.items[0]!, note: savedNote }],
    });
  });

  const agenda = render(<AgendaProtocolNote eventId={eventId} agendaItemId={itemId} />);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Saved TOP note' } });
  fireEvent.click(screen.getByRole('button', { name: /^Save$|^Speichern$/ }));
  await screen.findByRole('status');
  expect(
    screen
      .getByRole('link', { name: /Open meeting minutes|Zum Beschlussprotokoll/ })
      .getAttribute('href')
  ).toBe(`/event/${eventId}/protocol`);
  agenda.unmount();

  const { rerender } = render(<EventProtocolPage eventId={eventId} />);
  expect(await screen.findByText('Saved TOP note')).toBeTruthy();
  expect(mocks.preview).toHaveBeenNthCalledWith(1, {
    data: { eventId },
    headers: { Authorization: 'Bearer organizer-session' },
  });

  mocks.auth.session = { access_token: 'refreshed-session' };
  rerender(<EventProtocolPage eventId={eventId} />);
  await waitFor(() =>
    expect(mocks.preview).toHaveBeenLastCalledWith({
      data: { eventId },
      headers: { Authorization: 'Bearer refreshed-session' },
    })
  );
});

it('waits for the session and prompts for sign-in when the access token is missing', () => {
  mocks.rows.set('managerAccess', { id: eventId });
  mocks.auth.loading = true;
  const { rerender } = render(<EventProtocolPage eventId={eventId} />);
  const create = screen.getByRole<HTMLButtonElement>('button', {
    name: /Create draft|Entwurf anlegen/,
  });
  expect(create.disabled).toBe(true);
  expect(screen.queryByRole('alert')).toBeNull();

  mocks.auth.loading = false;
  mocks.auth.session = null;
  rerender(<EventProtocolPage eventId={eventId} />);
  expect(create.disabled).toBe(true);
  expect(screen.getByRole('alert').textContent).toBe('Sign in again to review the draft.');
  expect(mocks.preview).not.toHaveBeenCalled();
  expect(mocks.mutate).not.toHaveBeenCalled();
});

it('keeps publication explicit when a preview has become stale', async () => {
  mocks.rows.set('managerAccess', { id: eventId });
  mocks.rows.set('workspaceState', { draft_revision: 1 });
  mocks.preview.mockResolvedValue(workspace('approved'));
  mocks.mutate.mockReturnValue({
    server: Promise.resolve({
      type: 'error',
      error: { type: 'app', message: encodeAppError('event_protocol_stale') },
    }),
  });
  render(<EventProtocolPage eventId={eventId} />);

  fireEvent.click(
    await screen.findByRole('button', { name: /Publish minutes|Protokoll freigeben/ })
  );
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.queryByText('Minutes published.')).toBeNull();
});

it('prints the published report for an attendee using the keyboard', async () => {
  mocks.participant = true;
  mocks.rows.set('latestPublished', { content: snapshot, version: 1, published_at: Date.now() });
  const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
  const { container } = render(<EventProtocolPage eventId={eventId} />);

  expect(container.querySelector('[data-event-protocol-print]')?.textContent).toContain(
    'Short note'
  );
  const keyboard = userEvent.setup();
  await keyboard.tab();
  expect(document.activeElement).toBe(screen.getByRole('button', { name: /Print|Drucken/ }));
  await keyboard.keyboard('{Enter}');
  expect(print).toHaveBeenCalledOnce();
  expect(screen.queryByRole('button', { name: /Review draft|Entwurf prüfen/ })).toBeNull();
  print.mockRestore();
});

it('shows an access-denied state when neither query grants access', () => {
  render(<EventProtocolPage eventId={eventId} />);
  expect(screen.getByText('Access denied')).toBeTruthy();
});

it('displays and prints the chosen published version', async () => {
  mocks.participant = true;
  mocks.rows.set('latestPublished', { content: snapshot, version: 2, published_at: Date.now() });
  mocks.rows.set('publishedVersion.1', {
    content: { ...snapshot, title: 'First approved version' },
    version: 1,
    published_at: Date.now(),
  });
  const { container } = render(<EventProtocolPage eventId={eventId} />);

  const user = userEvent.setup();
  const versions = screen.getByRole<HTMLSelectElement>('combobox');
  await user.tab();
  expect(document.activeElement).toBe(versions);
  expect(versions.value).toBe('');
  await user.selectOptions(versions, '1');

  expect(container.querySelector('[data-event-protocol-print]')?.textContent).toContain(
    'First approved version'
  );
  await user.selectOptions(screen.getByRole('combobox'), '');
  expect(container.querySelector('[data-event-protocol-print]')?.textContent).toContain(
    'Board meeting'
  );
});

it('lets the organizer switch back to the published version with the keyboard', async () => {
  mocks.rows.set('managerAccess', { id: eventId });
  mocks.rows.set('workspaceState', { draft_revision: 1 });
  mocks.rows.set('latestPublished', {
    content: { ...snapshot, title: 'Published meeting' },
    version: 1,
    published_at: Date.now(),
    content_hash: 'b'.repeat(64),
  });
  render(<EventProtocolPage eventId={eventId} />);
  const showPublished = await screen.findByRole('button', {
    name: /Published version|Freigegebene Fassung/,
  });
  act(() => mocks.onUnsavedChange?.(true));
  expect((showPublished as HTMLButtonElement).disabled).toBe(true);
  act(() => mocks.onUnsavedChange?.(false));
  showPublished.focus();
  expect(document.activeElement).toBe(showPublished);
  await userEvent.setup().keyboard('{Enter}');
  expect(
    within(screen.getByTestId('protocol-editor')).getByRole('heading', {
      name: 'Published meeting',
    })
  ).toBeTruthy();
  expect(screen.queryByRole('heading', { name: 'Board meeting' })).toBeNull();
});

it.each([
  ['draft', 'beginSuggestions', /Open suggestions|Vorschlagsphase eröffnen/, 'suggestions'],
  [
    'suggestions',
    'submitFinal',
    /Submit version for final vote|Fassung zur Schlussabstimmung einreichen/,
    'final_vote',
  ],
] as const)(
  'handles failure and retry when advancing the %s workflow',
  async (phase, action, label, nextPhase) => {
    mocks.rows.set('managerAccess', { id: eventId });
    mocks.rows.set('workspaceState', { draft_revision: 1 });
    mocks.preview.mockResolvedValue(workspace(phase));
    let rejectAction: (error: Error) => void = () => undefined;
    mocks.action.mockReturnValueOnce(new Promise((_, reject) => (rejectAction = reject)));
    render(<EventProtocolPage eventId={eventId} />);

    const control = await screen.findByRole<HTMLButtonElement>('button', { name: label });
    expect(control.disabled).toBe(false);
    fireEvent.click(control);
    expect(control.disabled).toBe(true);
    fireEvent.click(control);
    expect(mocks.action).toHaveBeenCalledOnce();
    rejectAction(new Error('Permission denied'));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(control.disabled).toBe(false);

    mocks.preview.mockResolvedValue(workspace(nextPhase));
    fireEvent.click(control);
    await waitFor(() => expect(screen.queryByRole('button', { name: label })).toBeNull());
    expect(mocks.action).toHaveBeenLastCalledWith({
      data: {
        eventId,
        action,
        ...(action === 'submitFinal' ? { revision: 1, previewHash: 'a'.repeat(64) } : {}),
      },
      headers: { Authorization: 'Bearer organizer-session' },
    });
    expect(screen.queryByRole('alert')).toBeNull();
  }
);

it('blocks repeat requests during review and publication and reports a preview error', async () => {
  mocks.rows.set('managerAccess', { id: eventId });
  mocks.preview.mockResolvedValue(workspace('approved'));
  let rejectPreview: (error: Error) => void = () => undefined;
  mocks.preview.mockReturnValueOnce(
    new Promise((_, reject) => {
      rejectPreview = reject;
    })
  );
  render(<EventProtocolPage eventId={eventId} />);

  const review = screen.getByRole<HTMLButtonElement>('button', {
    name: /Create draft|Entwurf anlegen/,
  });
  await waitFor(() => expect(mocks.preview).toHaveBeenCalled());
  rejectPreview(new Error('Preview failed'));
  expect(await screen.findByRole('alert')).toBeTruthy();

  mocks.mutate.mockImplementationOnce(() => {
    mocks.rows.set('workspaceState', { draft_revision: 1 });
    return { server: Promise.resolve({ type: 'success' }) };
  });
  fireEvent.click(review);
  const publish = await screen.findByRole<HTMLButtonElement>('button', {
    name: /Publish minutes|Protokoll freigeben/,
  });
  mocks.mutate.mockReturnValueOnce({ server: new Promise(() => undefined) });
  fireEvent.click(publish);
  expect(publish.disabled).toBe(true);
});

it('shows loading and error states when opening a report or note', () => {
  function Content() {
    return (
      <>
        <EventProtocolPage eventId={eventId} />
        <AgendaProtocolNote eventId={eventId} agendaItemId={itemId} />
      </>
    );
  }
  mocks.rows.set('managerAccess', { id: eventId });
  mocks.queryState = 'unknown';
  const { rerender } = render(<Content />);
  expect(screen.queryByTestId('protocol-editor')).toBeNull();
  expect((screen.getByRole('textbox') as HTMLTextAreaElement).disabled).toBe(true);
  expect(
    screen
      .getByRole('link', { name: /Open meeting minutes|Zum Beschlussprotokoll/ })
      .getAttribute('href')
  ).toBe(`/event/${eventId}/protocol`);
  mocks.queryState = 'error';
  rerender(<Content />);
  expect(screen.getAllByRole('alert')).toHaveLength(2);
});

it('protects typed notes from being overwritten after a concurrent edit', async () => {
  mocks.rows.set('managerAccess', { id: eventId });
  mocks.rows.set('draft', { draft_revision: 1, phase: 'draft' });
  mocks.rows.set('note', { content: 'Old note', section_revision: 1 });
  const { rerender } = render(<AgendaProtocolNote eventId={eventId} agendaItemId={itemId} />);
  const field = screen.getByRole('textbox') as HTMLTextAreaElement;
  fireEvent.change(field, { target: { value: 'My note' } });

  mocks.rows.set('draft', { draft_revision: 2, phase: 'draft' });
  mocks.rows.set('note', { content: 'Concurrent note', section_revision: 2 });
  rerender(<AgendaProtocolNote eventId={eventId} agendaItemId={itemId} />);
  expect(field.value).toBe('My note');
  expect(
    (screen.getByRole('button', { name: /^Save$|^Speichern$/ }) as HTMLButtonElement).disabled
  ).toBe(true);

  fireEvent.click(
    screen.getByRole('button', { name: /Discard my changes|Meine Änderungen verwerfen/ })
  );
  expect(field.value).toBe('Concurrent note');
  fireEvent.change(field, { target: { value: 'My corrected note' } });
  const save = screen.getByRole<HTMLButtonElement>('button', { name: /^Save$|^Speichern$/ });
  fireEvent.click(save);
  expect(save.disabled).toBe(true);
  await waitFor(() =>
    expect(mocks.mutate).toHaveBeenLastCalledWith({
      name: 'saveNote',
      eventId,
      agendaItemId: itemId,
      content: 'My corrected note',
      revision: 2,
      sectionRevision: 2,
    })
  );
});

it('shows a rejected agenda-note save and lets the organizer retry it', async () => {
  mocks.rows.set('managerAccess', { id: eventId });
  mocks.rows.set('draft', { draft_revision: 1, phase: 'draft' });
  mocks.mutate.mockReturnValueOnce({
    server: Promise.resolve({
      type: 'error',
      error: { type: 'app', message: encodeAppError('permission_denied') },
    }),
  });
  render(<AgendaProtocolNote eventId={eventId} agendaItemId={itemId} />);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'My note' } });
  const save = screen.getByRole<HTMLButtonElement>('button', { name: /^Save$|^Speichern$/ });
  fireEvent.click(save);
  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toMatch(/permission|Berechtigung/i);
  expect(save.disabled).toBe(false);
  fireEvent.click(save);
  await waitFor(() => expect(mocks.mutate).toHaveBeenCalledTimes(2));
  expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('My note');
});

it('waits for the newer revision before letting an organizer reload after a save conflict', async () => {
  mocks.rows.set('managerAccess', { id: eventId });
  mocks.rows.set('draft', { draft_revision: 1, phase: 'draft' });
  mocks.mutate.mockReturnValueOnce({
    server: Promise.resolve({
      type: 'error',
      error: { type: 'app', message: encodeAppError('event_protocol_stale') },
    }),
  });
  const { rerender } = render(<AgendaProtocolNote eventId={eventId} agendaItemId={itemId} />);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'My note' } });
  fireEvent.click(screen.getByRole('button', { name: /^Save$|^Speichern$/ }));
  const reload = await screen.findByRole<HTMLButtonElement>('button', {
    name: /Discard my changes|Meine Änderungen verwerfen/,
  });
  expect(reload.disabled).toBe(true);
  mocks.rows.set('draft', { draft_revision: 2, phase: 'draft' });
  mocks.rows.set('note', { content: 'Newer note', section_revision: 1 });
  rerender(<AgendaProtocolNote eventId={eventId} agendaItemId={itemId} />);
  expect(reload.disabled).toBe(false);
});

it('opens only the selected minutes section for a participant and uses the frozen and published text', async () => {
  const otherItem = { ...snapshot.items[0]!, id: 'other-topic', note: 'Other topic note' };
  const live = { ...snapshot, items: [...snapshot.items, otherItem] };
  mocks.rows.set('workspaceState', { phase: 'suggestions' });
  mocks.preview.mockResolvedValue({ ...workspace('suggestions', live), manager: false });
  const { rerender } = render(<AgendaProtocolNote eventId={eventId} agendaItemId={itemId} />);
  expect(await screen.findByText('Short note')).toBeTruthy();
  expect(screen.queryByText('Other topic note')).toBeNull();
  expect(mocks.preview).toHaveBeenCalledWith({
    data: { eventId },
    headers: { Authorization: 'Bearer organizer-session' },
  });

  const frozen = { ...snapshot, items: [{ ...snapshot.items[0]!, note: 'Submitted note' }] };
  mocks.rows.set('workspaceState', { phase: 'final_vote' });
  mocks.preview.mockResolvedValue({ ...workspace('final_vote', live), manager: false, frozen });
  rerender(<AgendaProtocolNote eventId={eventId} agendaItemId={itemId} />);
  expect(await screen.findByText('Submitted note')).toBeTruthy();
  expect(screen.queryByTestId('protocol-editor')).toBeNull();
  expect(screen.queryByText('Short note')).toBeNull();

  mocks.rows.delete('workspaceState');
  mocks.rows.set('latestPublished', { content: frozen, version: 1 });
  rerender(<AgendaProtocolNote eventId={eventId} agendaItemId={itemId} />);
  expect(screen.getByText('Submitted note')).toBeTruthy();
  expect(screen.queryByRole('textbox')).toBeNull();
  mocks.rows.delete('latestPublished');
  rerender(<AgendaProtocolNote eventId={eventId} agendaItemId={itemId} />);
  expect(screen.queryByTestId('agenda-protocol')).toBeNull();
});

it('preserves new browser drafts when a save from the previous editor finishes after navigation', async () => {
  const viewerId = 'viewer';
  const key = `polity:protocol:suggestions:${viewerId}:${eventId}`;
  const options = { eventId, viewerId, accessToken: 'token', enabled: true };
  const firstDraft = {
    nativeId: 'native',
    agendaItemId: itemId,
    sectionRevision: 1,
    markup: 'First edit',
  };
  let finishSave: (draft: ProtocolSuggestionDraft) => void = () => undefined;
  mocks.saveDraft.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        finishSave = resolve;
      })
  );
  const previous = renderHook(() => useProtocolSuggestionDrafts(options));
  act(() => previous.result.current.stage(firstDraft));
  await waitFor(() => expect(mocks.saveDraft).toHaveBeenCalledTimes(1));
  const sent = mocks.saveDraft.mock.calls[0]?.[0].data.draft as ProtocolSuggestionDraft;
  previous.unmount();

  const current = renderHook(() => useProtocolSuggestionDrafts(options));
  expect(current.result.current.drafts.get(firstDraft.nativeId)).toMatchObject(firstDraft);
  const edited = { ...firstDraft, markup: 'Newer edit in the TOP editor' };
  const another = { ...firstDraft, nativeId: 'second', markup: 'Another proposal' };
  act(() => {
    current.result.current.stage(edited);
    current.result.current.stage(another);
  });
  await act(async () => finishSave(sent));
  expect(JSON.parse(sessionStorage.getItem(key) ?? '[]')).toEqual(
    expect.arrayContaining([expect.objectContaining(edited), expect.objectContaining(another)])
  );
});

it('preserves the published agenda snapshot, timing and results in the minutes report', () => {
  const started = Date.UTC(2030, 0, 10, 14, 30);
  const completed = started + 15 * 60_000;
  const item: ProtocolSnapshot['items'][number] = {
    ...snapshot.items[0]!,
    title: null,
    status: null,
    leadName: 'Alex Chair',
    plannedStartAt: started,
    plannedEndAt: null,
    activatedAt: null,
    completedAt: completed,
    speakers: [
      { id: 'named', name: 'Morgan Speaker', startAt: started, endAt: completed, completed: true },
      { id: 'anonymous', name: null, startAt: null, endAt: null, completed: false },
    ],
    results: [
      { kind: 'pending' },
      {
        kind: 'vote',
        outcome: 'passed',
        tallies: [
          { label: 'Yes', count: 12 },
          { label: null, count: 2 },
        ],
      },
      {
        kind: 'election',
        winners: ['Riley', null],
        tallies: [
          { label: 'Riley', count: 7 },
          { label: null, count: 3 },
        ],
      },
      { kind: 'election', winners: [], tallies: [] },
    ],
  };
  render(
    <EventProtocolReport
      eventId={eventId}
      snapshot={{
        ...snapshot,
        title: '',
        timeZone: 'Invalid/TimeZone',
        startAt: started,
        items: [item],
      }}
      publication={{ version: 3, publishedAt: completed, author: 'Minutes clerk' }}
    />
  );
  expect(screen.getByRole('heading', { name: 'Untitled event' })).toBeTruthy();
  expect(screen.getByText('Version 3')).toBeTruthy();
  expect(screen.getByText(/Published on.+Minutes clerk/)).toBeTruthy();
  expect(screen.getByRole('link', { name: '1. Untitled agenda item' }).getAttribute('href')).toBe(
    `/event/${eventId}/agenda/${itemId}`
  );
  expect(screen.getByText('Planned').nextElementSibling?.textContent?.trim()).toMatch(/–\s*—$/);
  expect(screen.getByText('Actual').nextElementSibling?.textContent?.trim()).toMatch(/^—\s*–/);
  expect(screen.getByText(/Alex Chair/)).toBeTruthy();
  expect(screen.getByText(/Morgan Speaker/)).toBeTruthy();
  expect(screen.getByText(/Speaker without a visible name · Pending/)).toBeTruthy();
  expect(screen.getByText('Short note')).toBeTruthy();
  expect(screen.getByText('Result pending')).toBeTruthy();
  expect(screen.getByText('Passed')).toBeTruthy();
  expect(screen.getByText(/Yes · 12/)).toBeTruthy();
  expect(screen.getByText(/Choice 2 · 2/)).toBeTruthy();
  expect(screen.getByText('Riley, Unnamed candidate elected')).toBeTruthy();
  expect(screen.getByText('Unnamed candidate · 3')).toBeTruthy();
  expect(screen.getByText('No candidate elected')).toBeTruthy();
});

it('renders an empty draft and an alternate agenda section without duplicating its note', () => {
  const { rerender } = render(
    <EventProtocolReport eventId={eventId} snapshot={{ ...snapshot, items: [] }} />
  );
  expect(screen.getByText('The agenda is empty.')).toBeTruthy();
  expect(screen.queryByRole('listitem')).toBeNull();

  rerender(
    <EventProtocolReport
      eventId={eventId}
      snapshot={snapshot}
      publication={{ version: 2, publishedAt: Date.UTC(2030, 0, 10), author: null }}
      renderSection={item => <p>Review {item.title}</p>}
    />
  );
  expect(screen.getByRole('link', { name: '1. Budget' })).toBeTruthy();
  expect(screen.getByText('Review Budget')).toBeTruthy();
  expect(screen.queryByText('Short note')).toBeNull();
});

it('shares the date for short time ranges and keeps both dates across local midnight', () => {
  const plannedStartAt = Date.UTC(2030, 0, 10, 22, 30);
  const plannedEndAt = plannedStartAt + 15 * 60_000;
  const completedAt = plannedStartAt + 60 * 60_000;
  render(
    <EventProtocolReport
      eventId={eventId}
      snapshot={{
        ...snapshot,
        timeZone: 'Europe/Berlin',
        items: [
          {
            ...snapshot.items[0]!,
            plannedStartAt,
            plannedEndAt,
            activatedAt: plannedStartAt,
            completedAt,
          },
        ],
      }}
    />
  );
  const dates = new Intl.DateTimeFormat('en', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Europe/Berlin',
  });
  expect(screen.getByText('Planned').nextElementSibling?.textContent).toBe(
    dates.formatRange(plannedStartAt, plannedEndAt)
  );
  expect(screen.getByText('Actual').nextElementSibling?.textContent).toBe(
    dates.formatRange(plannedStartAt, completedAt)
  );
});
