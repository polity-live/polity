/* @vitest-environment jsdom */

import { renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { ResolvedSuggestion } from '@/features/shared/ui/ui-platejs/block-suggestion';
import { useAmendmentEventSuggestions } from '../useAmendmentEventSuggestions';

const mocks = vi.hoisted(() => ({ assignIds: vi.fn(), success: vi.fn(), error: vi.fn() }));
vi.mock('@/features/documents/hooks/use-suggestion-id-assignment', () => ({
  useSuggestionIdAssignment: mocks.assignIds,
}));
vi.mock('@/features/shared/ui/ui/sonner', () => ({
  toast: { success: mocks.success, error: mocks.error },
}));
vi.mock('@/features/shared/hooks/use-translation', () => ({ translate: (key: string) => key }));
vi.mock('@/features/change-requests/utils/suggestion-extraction', () => ({
  createChangeRequestDiffSnapshot: () => ({
    change_type: 'insert',
    new_text: 'Reviewed suggestion',
    changed_character_count: 19,
  }),
}));

it('keeps a failed event suggestion pending and acknowledges the same revision after a retry', async () => {
  const content = [{ type: 'p', children: [{ text: 'Reviewed suggestion' }] }];
  const submit = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  const acknowledge = vi.fn();
  const { result } = renderHook(() =>
    useAmendmentEventSuggestions({
      enabled: true,
      userId: 'owner',
      amendmentId: 'amendment',
      processBranchId: null,
      documentId: 'document',
      discussions: [
        {
          id: 'suggestion',
          userId: 'owner',
          crId: 'CR-1',
          changeRequestEntityId: 'change-request',
          confirmationStatus: 'pending',
        },
      ] as Parameters<typeof useAmendmentEventSuggestions>[0]['discussions'],
      setDiscussions: vi.fn(),
      getLatestContent: () => content,
      getContentRevision: () => 4,
      acknowledgeEventSuggestionSave: acknowledge,
      discardLocalEventSuggestion: vi.fn(),
      editorOps: {
        handlePendingSuggestionSubmitted: submit,
      } as unknown as Parameters<typeof useAmendmentEventSuggestions>[0]['editorOps'],
    })
  );
  const suggestion = { suggestionId: 'suggestion' } as ResolvedSuggestion;
  await result.current.onEventSuggestionConfirm(suggestion);
  expect(mocks.error).toHaveBeenCalledExactlyOnceWith(
    'features.amendments.eventSuggestions.confirmFailed'
  );
  expect(acknowledge).not.toHaveBeenCalled();

  await result.current.onEventSuggestionConfirm(suggestion);
  expect(submit).toHaveBeenCalledTimes(2);
  expect(submit).toHaveBeenLastCalledWith({
    id: 'change-request',
    change_type: 'insert',
    new_text: 'Reviewed suggestion',
    changedCharacterCount: 19,
    documentContent: content,
    expectedContentRevision: 4,
  });
  expect(acknowledge).toHaveBeenCalledExactlyOnceWith(content, 4);
});
