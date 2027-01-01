/* @vitest-environment jsdom */

import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { translate } from '@/features/shared/hooks/use-translation';

const mocks = vi.hoisted(() => ({ editorProps: null as any, debug: vi.fn() }));
vi.mock('@/providers/auth-provider', () => ({ useAuth: () => ({ session: null }) }));

vi.mock('platejs/react', () => ({ Plate: ({ children }: any) => <div>{children}</div> }));
vi.mock('@/features/charts/context/ChartDatasetContext', () => ({
  ChartDatasetContextProvider: ({ children }: any) => <>{children}</>,
}));
vi.mock('../settings-dialog.tsx', () => ({ SettingsDialog: () => <div>settings</div> }));
vi.mock('@/features/shared/ui/ui-platejs/editor.tsx', () => ({
  Editor: (props: any) => {
    mocks.editorProps = props;
    return <div>editor</div>;
  },
  EditorContainer: ({ children }: any) => <div>{children}</div>,
}));
vi.mock('../suggestion-callbacks-context.tsx', () => ({
  SuggestionCallbacksProvider: ({ children }: any) => <>{children}</>,
}));
vi.mock('../mode-context.tsx', () => ({ ModeProvider: ({ children }: any) => <>{children}</> }));
vi.mock('../mode-sync.tsx', () => ({ ModeSync: () => null }));
vi.mock('@/features/editor/ui/RemoteCursorsSync', () => ({
  RemoteCursorsSync: () => <div>remote cursors</div>,
}));
vi.mock('@/features/shared/logic/editorSelectionDebug', () => ({
  editorSelectionDebugLog: mocks.debug,
  getActiveElementDebugInfo: () => ({ active: true }),
  summarizeSelection: (selection: unknown) => selection,
}));

import { PlateEditorView } from '../PlateEditorView';

function makeProps(overrides: Record<string, unknown> = {}) {
  return {
    currentMode: 'edit',
    datasetContext: null,
    documentId: 'document-1',
    editor: {
      selection: null,
      api: { toSlateRange: vi.fn() },
      tf: { insertText: vi.fn(), select: vi.fn() },
    },
    handleEditorChange: vi.fn(),
    isOwnerOrCollaborator: true,
    readOnly: false,
    showSettingsDialog: false,
    ...overrides,
  } as any;
}

function paste(types: string[], text = 'text') {
  const event = {
    clipboardData: { getData: vi.fn(() => text), types },
    currentTarget: screen.getByText('editor', { exact: true }),
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
  } as any;
  mocks.editorProps.onPasteCapture(event);
  return event;
}

describe('PlateEditorView branches', () => {
  it('shows document diagnostics only for a persisted document identifier', () => {
    const view = render(<PlateEditorView {...makeProps({ documentId: crypto.randomUUID() })} />);
    expect(screen.getByText(translate('common.aiTrace.title'))).toBeTruthy();
    view.rerender(<PlateEditorView {...makeProps({ documentId: 'temporary-editor' })} />);
    expect(screen.queryByText(translate('common.aiTrace.title'))).toBeNull();
  });
  it('guards non-suggestion and rich paste paths', () => {
    const view = render(<PlateEditorView {...makeProps()} />);
    paste(['text/plain']);

    view.rerender(<PlateEditorView {...makeProps({ currentMode: 'suggest_internal' })} />);
    paste(['text/plain', 'text/html']);
    paste(['text/html']);
  });

  it('ignores empty plain text and inserts non-empty suggestion text', () => {
    const props = makeProps({ currentMode: 'suggest_event' });
    render(<PlateEditorView {...props} />);
    paste(['text/plain'], '');
    const event = paste(['text/plain'], 'insert me');
    expect(event.preventDefault).toHaveBeenCalled();
    expect(event.stopPropagation).toHaveBeenCalled();
    expect(props.editor.tf.insertText).toHaveBeenCalledWith('insert me');
  });

  it('uses the current browser selection before pasting a plain-text suggestion', () => {
    const point = { path: [0, 0], offset: 6 };
    const range = { anchor: point, focus: point };
    const props = makeProps({ currentMode: 'suggest_event' });
    props.editor.api.toSlateRange.mockReturnValue(range);
    render(<PlateEditorView {...props} />);
    const selection = window.getSelection()!;
    const text = screen.getByText('editor', { exact: true }).firstChild!;
    selection.collapse(text, point.offset);
    try {
      paste(['text/plain'], 'append this');
      expect(props.editor.api.toSlateRange).toHaveBeenCalledWith(selection, { exactMatch: false });
      expect(props.editor.tf.select).toHaveBeenCalledWith(range);
      expect(props.editor.tf.select).toHaveBeenCalledBefore(props.editor.tf.insertText);
    } finally {
      selection.removeAllRanges();
    }
  });

  it('renders optional remote cursors and settings and logs focus', () => {
    const props = makeProps({
      remoteCursors: {
        enabled: true,
        entityId: 'entity',
        userId: 'user',
        userName: 'User',
      },
      showSettingsDialog: true,
    });
    const view = render(<PlateEditorView {...props} />);
    expect(screen.getByText('remote cursors')).toBeTruthy();
    expect(screen.getByText('settings')).toBeTruthy();
    mocks.editorProps.onFocus();
    expect(mocks.debug).toHaveBeenCalled();

    view.rerender(<PlateEditorView {...makeProps()} />);
    expect(screen.queryByText('remote cursors')).toBeNull();
    expect(screen.queryByText('settings')).toBeNull();
  });
});
