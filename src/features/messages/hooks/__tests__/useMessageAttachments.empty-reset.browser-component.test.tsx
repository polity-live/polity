import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useMessageAttachments } from '../useMessageAttachments';
import type { AssistantAttachmentOption } from '../../logic/assistantComposer';
import type { UploadAttachmentDescriptor } from '../../logic/uploadAttachmentCard';

const fixture = vi.hoisted(() => ({ votes: [], upload: vi.fn() }));
vi.mock('@/features/file-upload/hooks/use-upload-file', () => ({
  useUploadFile: () => ({
    uploadFile: fixture.upload,
  }),
}));
vi.mock('@/features/search/hooks/useSearchData', () => ({
  useSearchData: () => ({ data: undefined }),
}));
vi.mock('@/zero/votes/useVoteState', () => ({
  useVoteState: () => ({ votesWithDetails: fixture.votes }),
}));
afterEach(cleanup);

const attachmentOption: AssistantAttachmentOption = {
  key: 'group:one',
  entityType: 'group',
  label: 'One',
  searchText: 'one',
  attachment: { entityType: 'group', entityId: 'one', title: 'One' },
};

function deferredUpload() {
  let resolve!: (file: UploadAttachmentDescriptor) => void;
  const promise = new Promise<UploadAttachmentDescriptor>(resolvePromise => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

it('avoids empty resets while clearing real attachments on conversation changes and explicit clears', () => {
  let renders = 0;
  const hook = renderHook(
    ({ key }) => {
      renders++;
      return useMessageAttachments(key, false);
    },
    { initialProps: { key: 'thread-1' } }
  );
  const emptySelection = hook.result.current.selectedAttachments;
  expect(renders).toBe(1);
  act(() => hook.result.current.clearAttachments());
  expect(renders).toBe(1);
  expect(hook.result.current.selectedAttachments).toBe(emptySelection);
  hook.rerender({ key: 'thread-2' });
  expect(renders).toBe(2);
  expect(hook.result.current.selectedAttachments).toBe(emptySelection);

  act(() => hook.result.current.addAttachment(attachmentOption));
  expect(hook.result.current.selectedAttachments).toEqual([attachmentOption.attachment]);
  hook.rerender({ key: 'thread-3' });
  expect(hook.result.current.selectedAttachments).toEqual([]);
  act(() => hook.result.current.addAttachment(attachmentOption));
  act(() => hook.result.current.clearAttachments());
  expect(hook.result.current.selectedAttachments).toEqual([]);
});

it('keeps late uploads out of the selected conversation after switching away and back', async () => {
  const previousFile = new File(['previous'], 'previous.txt', { type: 'text/plain' });
  const currentFile = new File(['current'], 'current.txt', { type: 'text/plain' });
  const uploaded = (file: File): UploadAttachmentDescriptor => ({
    key: file.name,
    url: `https://files.test/${file.name}`,
    name: file.name,
    size: file.size,
    type: file.type,
  });
  const previousUpload = deferredUpload();
  const currentUpload = deferredUpload();
  fixture.upload
    .mockReturnValueOnce(previousUpload.promise)
    .mockReturnValueOnce(currentUpload.promise);
  const hook = renderHook(({ key }) => useMessageAttachments(key, false), {
    initialProps: { key: 'thread-1' },
  });

  const startUpload = (file: File) => {
    let pending!: ReturnType<typeof hook.result.current.addUploadedFiles>;
    act(() => {
      pending = hook.result.current.addUploadedFiles([file]);
    });
    return pending;
  };

  const previous = startUpload(previousFile);
  expect(hook.result.current.uploadingAttachmentName).toBe(previousFile.name);
  hook.rerender({ key: 'thread-2' });
  expect(hook.result.current.isUploadingAttachments).toBe(false);
  hook.rerender({ key: 'thread-1' });
  const current = startUpload(currentFile);
  await act(async () => {
    previousUpload.resolve(uploaded(previousFile));
    await previous;
  });
  expect(hook.result.current.uploadingAttachmentName).toBe(currentFile.name);
  expect(hook.result.current.selectedAttachments).toEqual([]);
  await act(async () => {
    currentUpload.resolve(uploaded(currentFile));
    await current;
  });

  expect(hook.result.current.isUploadingAttachments).toBe(false);
  expect(hook.result.current.selectedAttachments.map(attachment => attachment.title)).toEqual([
    currentFile.name,
  ]);
});
