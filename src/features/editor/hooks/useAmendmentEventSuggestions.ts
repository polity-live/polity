import { useCallback, useMemo } from 'react';
import { useSuggestionIdAssignment } from '@/features/documents/hooks/use-suggestion-id-assignment';
import { createChangeRequestDiffSnapshot } from '@/features/change-requests/utils/suggestion-extraction';
import { translate as t } from '@/features/shared/hooks/use-translation';
import { toast } from '@/features/shared/ui/ui/sonner';
import type { ResolvedSuggestion } from '@/features/shared/ui/ui-platejs/block-suggestion';
import type { EditorActions, TDiscussion } from '../types';
import type { useEditorOperations } from './useEditorOperations';

interface EventSuggestionOptions {
  enabled: boolean;
  userId?: string;
  amendmentId?: string;
  processBranchId: string | null;
  documentId: string;
  discussions: TDiscussion[];
  setDiscussions: EditorActions['setDiscussions'];
  getLatestContent: EditorActions['getLatestContent'];
  getContentRevision: EditorActions['getContentRevision'];
  acknowledgeEventSuggestionSave: EditorActions['acknowledgeEventSuggestionSave'];
  discardLocalEventSuggestion: EditorActions['discardLocalEventSuggestion'];
  editorOps: ReturnType<typeof useEditorOperations>;
}

function getDiscussionId(suggestion: ResolvedSuggestion) {
  return (
    suggestion.keyId?.replace(/^suggestion_/, '') ||
    suggestion.suggestionId ||
    (suggestion as { id?: string }).id
  );
}

export function useAmendmentEventSuggestions({
  enabled,
  userId,
  amendmentId,
  processBranchId,
  documentId,
  discussions,
  setDiscussions,
  getLatestContent,
  getContentRevision,
  acknowledgeEventSuggestionSave,
  discardLocalEventSuggestion,
  editorOps,
}: EventSuggestionOptions) {
  const pendingWrites = useMemo(
    () => new Map<string, Promise<string | null>>(),
    [documentId, processBranchId]
  );

  const createPending = useCallback(
    ({
      crId,
      discussionId,
      changeRequestEntityId,
      discussions: nextDiscussions,
    }: {
      crId: string;
      discussionId: string;
      changeRequestEntityId: string;
      discussions: TDiscussion[];
    }) => {
      if (!enabled || !amendmentId) return Promise.resolve(null);
      const pending = pendingWrites.get(discussionId);
      if (pending) return pending;

      const documentContent = getLatestContent();
      const revision = getContentRevision();
      if (revision === undefined) return Promise.resolve(null);
      const { changed_character_count, ...snapshot } = createChangeRequestDiffSnapshot(
        discussionId,
        documentContent
      );
      if (!snapshot.change_type) return Promise.resolve(null);

      const write = editorOps
        .handleSuggestionCreated({
          id: changeRequestEntityId,
          crId,
          discussionId,
          amendmentId,
          processBranchId,
          ...snapshot,
          changedCharacterCount: changed_character_count,
          status: 'pending_submission',
          votingStatus: 'pending_submission',
          documentContent,
          discussions: nextDiscussions,
          expectedContentRevision: revision,
        })
        .then(created => {
          if (!created) {
            pendingWrites.delete(discussionId);
            return null;
          }
          acknowledgeEventSuggestionSave(documentContent, revision);
          return changeRequestEntityId;
        });
      pendingWrites.set(discussionId, write);
      return write;
    },
    [
      enabled,
      amendmentId,
      processBranchId,
      pendingWrites,
      getLatestContent,
      getContentRevision,
      editorOps,
      acknowledgeEventSuggestionSave,
    ]
  );

  const handleChangeRequestCreate = useCallback(
    async (input: Parameters<typeof createPending>[0]) => Boolean(await createPending(input)),
    [createPending]
  );

  useSuggestionIdAssignment({
    enabled,
    confirmationMode: 'event_suggestion',
    eventAuthorId: userId,
    documentId,
    getDocumentContent: getLatestContent,
    discussions,
    onDiscussionsUpdate: setDiscussions,
    onChangeRequestCreate: handleChangeRequestCreate,
  });

  const onEventSuggestionConfirm = useCallback(
    async (suggestion: ResolvedSuggestion) => {
      if (!enabled || !amendmentId) return;
      const discussion = discussions.find(item => item.id === getDiscussionId(suggestion));
      if (!discussion) {
        toast.error(t('features.amendments.eventSuggestions.confirmMissingDiscussion'));
        return;
      }
      if (discussion.userId !== userId || discussion.confirmationStatus === 'confirmed') return;
      const crId = discussion.crId || suggestion.crId;
      if (!crId) {
        toast.error(t('features.amendments.eventSuggestions.confirmMissingCrId'));
        return;
      }
      const changeRequestEntityId = discussion.changeRequestEntityId ?? crypto.randomUUID();
      const id =
        discussion.changeRequestEntityId ??
        (await createPending({
          crId,
          discussionId: discussion.id,
          changeRequestEntityId,
          discussions: discussions.map(item =>
            item.id === discussion.id
              ? {
                  ...item,
                  crId,
                  changeRequestEntityId,
                  confirmationStatus: 'pending',
                  changeRequestStatus: 'pending_submission',
                }
              : item
          ),
        }));
      const documentContent = getLatestContent();
      const revision = getContentRevision();
      const { changed_character_count, ...snapshot } = createChangeRequestDiffSnapshot(
        discussion.id,
        documentContent
      );
      const submitted =
        id &&
        revision !== undefined &&
        snapshot.change_type &&
        (await editorOps.handlePendingSuggestionSubmitted({
          id,
          ...snapshot,
          changedCharacterCount: changed_character_count,
          documentContent,
          expectedContentRevision: revision,
        }));
      if (!submitted || revision === undefined) {
        toast.error(t('features.amendments.eventSuggestions.confirmFailed'));
        return;
      }
      acknowledgeEventSuggestionSave(documentContent, revision);
      pendingWrites.delete(discussion.id);
      toast.success(t('features.amendments.eventSuggestions.confirmed'));
    },
    [
      enabled,
      amendmentId,
      discussions,
      userId,
      createPending,
      getLatestContent,
      getContentRevision,
      editorOps,
      acknowledgeEventSuggestionSave,
      pendingWrites,
    ]
  );

  const onEventSuggestionCancel = useCallback(
    async (suggestion: ResolvedSuggestion) => {
      if (!enabled) return;
      const discussion = discussions.find(item => item.id === getDiscussionId(suggestion));
      if (!discussion) return;
      if (discussion.userId !== userId || discussion.confirmationStatus === 'confirmed') {
        throw new Error(t('features.amendments.eventSuggestions.cancelConfirmed'));
      }
      const id = discussion.changeRequestEntityId ?? (await pendingWrites.get(discussion.id));
      const revision = getContentRevision();
      if (revision === undefined) return;
      if (id && !(await editorOps.handlePendingSuggestionDiscarded(id, revision))) {
        const message = t('features.amendments.eventSuggestions.cancelFailed');
        toast.error(message);
        throw new Error(message);
      }
      pendingWrites.delete(discussion.id);
      discardLocalEventSuggestion(discussion.id, id ? revision : undefined);
      toast.success(t('features.amendments.eventSuggestions.cancelled'));
    },
    [
      discussions,
      enabled,
      userId,
      pendingWrites,
      editorOps,
      getContentRevision,
      discardLocalEventSuggestion,
    ]
  );

  return { onEventSuggestionConfirm, onEventSuggestionCancel };
}
