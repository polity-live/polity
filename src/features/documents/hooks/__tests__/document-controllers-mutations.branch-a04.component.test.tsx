/* @vitest-environment jsdom */

import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  confirm: vi.fn(),
  createFullAmendment: vi.fn(),
  deleteDocument: vi.fn(),
  facadeDocuments: [] as any[],
  navigate: vi.fn(),
  pql: { items: [] } as any,
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
  track: vi.fn(),
  wait: vi.fn(),
}));

vi.mock('@tanstack/react-router', () => ({ useNavigate: () => state.navigate }));
vi.mock('@/features/shared/ui/ui/sonner', () => ({
  toast: { error: state.toastError, success: state.toastSuccess },
}));
vi.mock('@/features/shared/hooks/use-translation', () => ({ translate: (key: string) => key }));
vi.mock('@/zero/documents/useDocumentActions', () => ({
  useDocumentActions: () => ({
    deleteDocument: state.deleteDocument,
  }),
}));
vi.mock('@/zero/amendments/useAmendmentActions', () => ({
  useAmendmentActions: () => ({ createFullAmendment: state.createFullAmendment }),
}));
vi.mock('@/zero/mutate-with-server-check', () => ({
  serverConfirmed: (...args: unknown[]) => state.confirm(...args),
  waitForClientApply: (...args: unknown[]) => state.wait(...args),
}));
vi.mock('@/features/notifications/utils/mutation-finalization', () => ({
  trackMutationFinalization: (...args: unknown[]) => state.track(...args),
}));
vi.mock('../useGroupDocuments', () => ({
  useGroupDocuments: () => ({ documents: state.facadeDocuments, isLoading: false }),
}));
vi.mock('@/features/pql/hooks/usePqlCollection', () => ({
  usePqlCollection: () => state.pql,
}));

import { useCreateDocumentDialogController } from '../useCreateDocumentDialogController';
import { useDocumentMutations } from '../useDocumentMutations';
import { useGroupDocumentsList } from '../useGroupDocumentsList';

beforeEach(() => {
  vi.clearAllMocks();
  state.facadeDocuments = [];
  state.createFullAmendment.mockReturnValue({
    client: Promise.resolve(),
    server: Promise.resolve(),
  });
  state.deleteDocument.mockReturnValue({ client: Promise.resolve(), server: Promise.resolve() });
  state.confirm.mockResolvedValue(undefined);
  state.wait.mockResolvedValue(undefined);
  vi.spyOn(crypto, 'randomUUID')
    .mockReturnValueOnce('00000000-0000-4000-8000-000000000001')
    .mockReturnValueOnce('00000000-0000-4000-8000-000000000002')
    .mockReturnValue('00000000-0000-4000-8000-000000000003');
});

afterEach(() => vi.restoreAllMocks());

describe('create document dialog controller remaining branches', () => {
  it('rejects blank titles and accepts a valid title', async () => {
    const onCreateDocument = vi.fn(async () => true);
    const { result } = renderHook(() =>
      useCreateDocumentDialogController({ onCreateDocument, isCreating: false })
    );
    await act(() => result.current.onCreate());
    expect(onCreateDocument).not.toHaveBeenCalled();
    act(() => {
      result.current.onOpenChange(true);
      result.current.onTitleChange('Document');
    });
    await act(() => result.current.onCreate());
    expect(onCreateDocument).toHaveBeenCalledWith('Document');
    expect(result.current).toMatchObject({ isOpen: false, title: '' });
  });

  it('keeps the original title and dialog open until a retry succeeds', async () => {
    const onCreateDocument = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const { result } = renderHook(() =>
      useCreateDocumentDialogController({ onCreateDocument, isCreating: false })
    );
    act(() => {
      result.current.onOpenChange(true);
      result.current.onTitleChange('  Draft council briefing  ');
    });
    await act(() => result.current.onCreate());
    expect(result.current).toMatchObject({
      isOpen: true,
      hasError: true,
      title: '  Draft council briefing  ',
    });

    await act(() => result.current.onCreate());
    expect(onCreateDocument.mock.calls).toEqual([
      ['Draft council briefing'],
      ['Draft council briefing'],
    ]);
    expect(result.current).toMatchObject({ isOpen: false, hasError: false, title: '' });
  });

  it('handles Enter, busy Enter, and unrelated keys independently', async () => {
    const onCreateDocument = vi.fn(async () => true);
    const idle = renderHook(() =>
      useCreateDocumentDialogController({ onCreateDocument, isCreating: false })
    );
    act(() => idle.result.current.onTitleChange('Enter title'));
    act(() => idle.result.current.onKeyDown({ key: 'Other' } as never));
    await act(async () => idle.result.current.onKeyDown({ key: 'Enter' } as never));

    const busy = renderHook(() =>
      useCreateDocumentDialogController({ onCreateDocument, isCreating: true })
    );
    act(() => busy.result.current.onTitleChange('Busy title'));
    act(() => busy.result.current.onKeyDown({ key: 'Enter' } as never));
    expect(onCreateDocument).toHaveBeenCalledTimes(1);
  });
});

describe('document mutation remaining branches', () => {
  it('rejects a blank title and creates a valid document', async () => {
    const { result } = renderHook(() => useDocumentMutations('group-1'));
    await expect(result.current.createDocument('  ', 'group-1', 'user-1')).resolves.toBeNull();
    expect(state.toastError).toHaveBeenCalledTimes(1);

    await expect(result.current.createDocument('Title', 'group-1', 'user-1')).resolves.toBe(
      '00000000-0000-4000-8000-000000000002'
    );
    expect(state.track).toHaveBeenCalledOnce();
    expect(state.confirm).toHaveBeenCalledOnce();
    expect(state.navigate).toHaveBeenCalledWith({
      to: '/group/group-1/editor/00000000-0000-4000-8000-000000000002',
    });
  });

  it('reports pre-finalization failure but suppresses duplicate post-finalization errors', async () => {
    const pre = renderHook(() => useDocumentMutations('group-1'));
    state.createFullAmendment.mockImplementationOnce(() => {
      throw new Error('early');
    });
    await expect(
      pre.result.current.createDocument('Title', 'group-1', 'user-1')
    ).resolves.toBeNull();
    expect(state.toastError).toHaveBeenCalledOnce();

    vi.clearAllMocks();
    state.confirm.mockRejectedValueOnce(new Error('late'));
    const post = renderHook(() => useDocumentMutations('group-1'));
    await expect(
      post.result.current.createDocument('Title', 'group-1', 'user-1')
    ).resolves.toBeNull();
    expect(state.track).toHaveBeenCalledOnce();
    expect(state.toastError).not.toHaveBeenCalled();
    expect(state.navigate).not.toHaveBeenCalled();
  });

  it('deletes successfully and reports delete failures', async () => {
    const { result } = renderHook(() => useDocumentMutations('group-1'));
    await expect(result.current.deleteDocument('document-1')).resolves.toBe(true);
    expect(state.toastSuccess).toHaveBeenCalledOnce();
    state.wait.mockRejectedValueOnce(new Error('delete failed'));
    await expect(result.current.deleteDocument('document-1')).resolves.toBe(false);
    expect(state.toastError).toHaveBeenCalledOnce();
  });
});

describe('group documents list remaining branches', () => {
  it('skips creation without a user and creates when a user is present', async () => {
    const missing = renderHook(() => useGroupDocumentsList({ groupId: 'group-1' }));
    await act(() => missing.result.current.onCreateDocument('Title'));
    expect(state.createFullAmendment).not.toHaveBeenCalled();

    const present = renderHook(() =>
      useGroupDocumentsList({ groupId: 'group-1', groupName: 'Group', userId: 'user-1' })
    );
    await act(() => present.result.current.onCreateDocument('Title'));
    expect(state.createFullAmendment).toHaveBeenLastCalledWith(
      expect.objectContaining({
        group_document: true,
        amendment: expect.objectContaining({
          id: '00000000-0000-4000-8000-000000000001',
          group_id: 'group-1',
          document_id: null,
        }),
        document: expect.objectContaining({
          id: '00000000-0000-4000-8000-000000000002',
          amendment_id: '00000000-0000-4000-8000-000000000001',
          content: expect.any(Array),
          editing_mode: 'single',
        }),
        document_collaborator: expect.objectContaining({
          user_id: 'user-1',
          document_id: '00000000-0000-4000-8000-000000000002',
        }),
      }),
      { notificationMode: 'silent' }
    );
  });
});
