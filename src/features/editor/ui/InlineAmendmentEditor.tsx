'use client';

/**
 * Inline Amendment Editor
 *
 * A compact interactive editor for embedding in CR card previews.
 * Uses useEditor internally for state management and persistence.
 * Renders PlateEditor in suggest_event mode with the toolbar.
 */

import { useMemo, useCallback } from 'react';
import { useEditor } from '../hooks/useEditor';
import { useEditorOperations } from '../hooks/useEditorOperations';
import { useEditorUsers } from '../hooks/useEditorUsers';
import { useAmendmentEventSuggestions } from '../hooks/useAmendmentEventSuggestions';
import type { ResolvedSuggestion } from '@/features/shared/ui/ui-platejs/block-suggestion';
import type { EditorUser } from '../types';
import type { EditingMode } from '@/zero/amendments/editing-mode-policy';

interface InlineAmendmentEditorProps {
  amendmentId: string;
  userId?: string;
  userRecord?: {
    id: string;
    name?: string;
    email?: string | null;
    avatar?: string;
  };
  agendaItemId?: string;
  processBranchId?: string | null;
  /** Editor mode to use — defaults to 'suggest_event' */
  editingMode?: EditingMode | null;
}
import { InlineAmendmentEditorView } from './InlineAmendmentEditorView';

export function InlineAmendmentEditor({
  amendmentId,
  userId,
  userRecord,
  agendaItemId,
  processBranchId,
  editingMode,
}: InlineAmendmentEditorProps) {
  const resolvedMode = (
    editingMode === 'event_final_closing_vote' ? 'event_final_closing_vote' : 'suggest_event'
  ) as 'suggest_event' | 'event_final_closing_vote';
  const {
    entity,
    isLoading,
    content,
    discussions,
    mode,
    selectedCrIds,
    setContent,
    setDiscussions,
    setSelectedCrIds,
    getLatestContent,
    saveDocumentContent,
    getContentRevision,
    acknowledgeEventSuggestionSave,
    discardLocalEventSuggestion,
    canSuggestInEvent,
  } = useEditor({
    entityType: 'amendment',
    entityId: amendmentId,
    userId,
    agendaItemId,
    processBranchId,
  });

  const contentEntityId = entity?.id ?? '';
  const amendmentIdFromEntity = entity?.metadata?.amendmentId;
  const effectiveProcessBranchId = entity?.metadata?.processBranchId ?? processBranchId ?? null;

  const editorOps = useEditorOperations('amendment', contentEntityId, saveDocumentContent);

  const entityCurrentUser = useMemo<EditorUser | undefined>(() => {
    if (!userId || !entity) return undefined;
    if (entity.owner?.id === userId) return entity.owner;
    return (
      entity.collaborators.find(collab => collab.user?.id === userId)?.user ??
      entity.extraUsers?.find(user => user.id === userId)
    );
  }, [entity, userId]);

  const currentUser: EditorUser | undefined = useMemo(() => {
    if (!userId) return undefined;
    return {
      id: userId,
      name:
        userRecord?.name ||
        entityCurrentUser?.name ||
        userRecord?.email ||
        entityCurrentUser?.email ||
        'Anonymous',
      email: userRecord?.email ?? entityCurrentUser?.email,
      avatarUrl: userRecord?.avatar || entityCurrentUser?.avatarUrl,
    };
  }, [entityCurrentUser, userId, userRecord]);

  const editorUsers = useEditorUsers(entity, currentUser);

  const { onEventSuggestionConfirm, onEventSuggestionCancel } = useAmendmentEventSuggestions({
    enabled: canSuggestInEvent && resolvedMode === 'suggest_event',
    userId,
    amendmentId: amendmentIdFromEntity,
    processBranchId: effectiveProcessBranchId,
    documentId: contentEntityId,
    discussions,
    setDiscussions,
    getLatestContent,
    getContentRevision,
    acknowledgeEventSuggestionSave,
    discardLocalEventSuggestion,
    editorOps,
  });

  const onSuggestionAccepted = useCallback(
    async (suggestion: ResolvedSuggestion) => {
      if (!contentEntityId || !userId || !content) return;
      const { updatedDiscussions } = await editorOps.handleSuggestionAccepted(
        userId,
        content,
        discussions,
        suggestion,
        mode,
        amendmentIdFromEntity,
        effectiveProcessBranchId
      );
      setDiscussions(updatedDiscussions);
    },
    [
      contentEntityId,
      userId,
      content,
      discussions,
      mode,
      amendmentIdFromEntity,
      effectiveProcessBranchId,
      setDiscussions,
      editorOps,
    ]
  );

  const onSuggestionDeclined = useCallback(
    async (suggestion: ResolvedSuggestion) => {
      if (!contentEntityId || !userId || !content) return;
      const { updatedDiscussions } = await editorOps.handleSuggestionDeclined(
        userId,
        content,
        discussions,
        suggestion,
        mode,
        amendmentIdFromEntity,
        effectiveProcessBranchId
      );
      setDiscussions(updatedDiscussions);
    },
    [
      contentEntityId,
      userId,
      content,
      discussions,
      mode,
      amendmentIdFromEntity,
      effectiveProcessBranchId,
      setDiscussions,
      editorOps,
    ]
  );

  return (
    <InlineAmendmentEditorView
      amendmentId={amendmentId}
      userId={userId}
      userRecord={userRecord}
      agendaItemId={agendaItemId}
      editingMode={editingMode}
      resolvedMode={resolvedMode}
      entity={entity}
      isLoading={isLoading}
      content={content}
      discussions={discussions}
      mode={mode}
      selectedCrIds={selectedCrIds}
      setContent={setContent}
      setDiscussions={setDiscussions}
      setSelectedCrIds={setSelectedCrIds}
      contentEntityId={contentEntityId}
      amendmentIdFromEntity={amendmentIdFromEntity}
      editorOps={editorOps}
      currentUser={currentUser}
      editorUsers={editorUsers}
      canSuggestInEvent={canSuggestInEvent}
      onSuggestionAccepted={onSuggestionAccepted}
      onSuggestionDeclined={onSuggestionDeclined}
      onEventSuggestionConfirm={onEventSuggestionConfirm}
      onEventSuggestionCancel={onEventSuggestionCancel}
    />
  );
}
