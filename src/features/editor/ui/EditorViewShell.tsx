'use client';

import { bindEditorStripWheel } from '@/features/shared/utils/bindEditorStripWheel';
import { getEditingModeOption } from '@/features/shared/ui/status/EditingMode';
import { isEditingMode } from '@/zero/amendments/editing-mode-policy';
import { useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { FileText } from 'lucide-react';

import { ShareButton } from '@/features/shared/ui/action-buttons/ShareButton.tsx';
import { PageSkeleton } from '@/features/shared/ui/feedback';
import { PlateEditor } from '@/features/shared/ui/kit-platejs/plate-editor';
import { BadgeControl } from '@/features/shared/ui/status/StatusBadges';
import { Card, CardContent, CardDescription, CardHeader } from '@/features/shared/ui/ui/card';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { cn } from '@/features/shared/utils/utils';
import {
  applyChangeRequestMotionDelays,
  shouldUpdateChangeRequestMotionForMutations,
} from '../logic/changeRequestMotion';
import type { EditorViewModel } from '../hooks/useEditorViewModel';

import { EditorHeader } from './EditorHeader';
import { InviteCollaboratorDialog } from './InviteCollaboratorDialog';
import { OnlineCollaboratorAvatars } from './OnlineCollaboratorAvatars';
import { SuggestionViewToggle } from './SuggestionViewToggle';
import { VersionControl } from './VersionControl';

interface EditorViewShellProps {
  model: EditorViewModel;
}

export const documentEditorContentClass = 'px-0 md:px-[max(64px,calc(50%-350px))]';

export function DocumentEditorSurface({
  toolbar,
  heading,
  metadata,
  description,
  children,
  compact = false,
  tutorialAnchor,
}: {
  toolbar?: ReactNode;
  heading: ReactNode;
  metadata?: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  compact?: boolean;
  tutorialAnchor?: string;
}) {
  return (
    <div data-document-editor className={cn('w-full pb-8', compact ? 'pt-7' : 'pt-8')}>
      {toolbar ? (
        <div
          ref={bindEditorStripWheel}
          data-editor-strip="document-actions"
          data-swipe-lock
          className="scrollbar-hide mb-3 overflow-x-auto"
        >
          <div className="flex w-max min-w-full items-center justify-end gap-4">{toolbar}</div>
        </div>
      ) : null}
      <Card data-ui-document="" className="min-w-0" data-tutorial-anchor={tutorialAnchor}>
        <CardHeader>
          <div className="flex min-w-0 items-start gap-4">
            <FileText className="h-8 w-8 shrink-0" />
            <div className="min-w-0 flex-1">{heading}</div>
          </div>
          {description ? <CardDescription>{description}</CardDescription> : null}
          {metadata ? (
            <div className="mt-4 flex flex-wrap items-center gap-4 text-sm">{metadata}</div>
          ) : null}
        </CardHeader>
        <CardContent className="min-w-0">{children}</CardContent>
      </Card>
    </div>
  );
}

export function EditorViewShell({ model }: EditorViewShellProps) {
  const {
    activeCursorUserIds,
    amendmentId,
    amendmentTitle,
    canManageChangeRequestVotes,
    canVoteOnChangeRequests,
    canSuggestInEvent,
    capabilities,
    compactToolbarSpacing,
    content,
    contentEntityId,
    currentUser,
    discussions,
    editorUsers,
    entity,
    entityId,
    entityType,
    existingCollaboratorIds,
    getLatestContent,
    hasAccess,
    hasUnsavedChanges,
    isEditingTitle,
    isLoading,
    isOwnerOrCollaborator,
    isSavingTitle,
    mode,
    modeDisabledReasons,
    onSuggestionAccepted,
    onSuggestionDeclined,
    onEventSuggestionConfirm,
    onEventSuggestionCancel,
    onFinalizeInternalVote,
    onVoteAbstain,
    onVoteAccept,
    onVoteReject,
    onlinePeerMap,
    presenceColorByUserId,
    readOnly,
    restoreVersion,
    saveStatus,
    showTopToolbar,
    selectedCrIds,
    setActiveCursorUserIds,
    setContent,
    setDiscussions,
    setIsEditingTitle,
    setMode,
    setSelectedCrIds,
    setTitle,
    statusBadgeLabel,
    title,
    userColor,
    userId,
  } = model;
  const { t } = useTranslation();
  const changeRequestMotionScopeRef = useRef<HTMLDivElement>(null);
  const changeRequestMotionSignatureRef = useRef<string | undefined>(undefined);
  const enableChangeRequestLoadMotion = entityType === 'amendment' || entityType === 'blog';
  const isAmendmentEventPhase =
    entityType === 'amendment' && (mode === 'suggest_event' || mode === 'event_final_closing_vote');
  const canWriteEventSuggestion = mode === 'suggest_event' && canSuggestInEvent && !readOnly;
  const plateReadOnly = readOnly || (isAmendmentEventPhase && !canWriteEventSuggestion);

  useLayoutEffect(() => {
    if (!enableChangeRequestLoadMotion) {
      return;
    }

    const scope = changeRequestMotionScopeRef.current;

    if (!scope) {
      return;
    }

    changeRequestMotionSignatureRef.current = undefined;
    scope.setAttribute('data-change-request-motion-ready', 'false');
    scope.setAttribute('data-change-request-motion-complete', 'false');

    let completionTimeout: ReturnType<typeof setTimeout> | undefined;
    const completeMotion = () => {
      scope.setAttribute('data-change-request-motion-ready', 'true');
      scope.setAttribute('data-change-request-motion-complete', 'true');
      observer?.disconnect();
    };
    const scheduleCompletion = (durationMs: number) => {
      if (completionTimeout) {
        clearTimeout(completionTimeout);
      }
      completionTimeout = setTimeout(completeMotion, durationMs);
    };

    const observer =
      typeof MutationObserver === 'undefined'
        ? undefined
        : new MutationObserver(mutations => {
            if (!shouldUpdateChangeRequestMotionForMutations(mutations)) {
              return;
            }

            const motion = applyChangeRequestMotionDelays(
              scope,
              changeRequestMotionSignatureRef.current
            );

            if (motion.didChange) {
              changeRequestMotionSignatureRef.current = motion.signature;
              scheduleCompletion(motion.totalDurationMs);
            }
          });

    const initialMotion = applyChangeRequestMotionDelays(
      scope,
      changeRequestMotionSignatureRef.current
    );
    changeRequestMotionSignatureRef.current = initialMotion.signature;
    scope.setAttribute('data-change-request-motion-ready', 'true');
    scheduleCompletion(initialMotion.totalDurationMs);

    observer?.observe(scope, {
      attributeFilter: ['data-suggestion-id', 'data-suggestion-ids'],
      attributes: true,
      childList: true,
      subtree: true,
    });

    return () => {
      if (completionTimeout) {
        clearTimeout(completionTimeout);
      }
      observer?.disconnect();
    };
  }, [contentEntityId, enableChangeRequestLoadMotion]);

  // Loading state
  if (isLoading) {
    return <PageSkeleton variant="settings" label={t('common.loading.pageSkeleton.settings')} />;
  }

  // Not found state
  if (!entity) {
    return (
      <Card surface="canvas">
        <CardContent align="center" className="flex flex-col items-center justify-center py-20">
          <p className="text-muted-foreground text-lg">{t('features.editor.errors.notFound')}</p>
        </CardContent>
      </Card>
    );
  }

  // No access state
  if (!hasAccess) {
    return (
      <Card surface="canvas">
        <CardContent align="center" className="flex flex-col items-center justify-center py-20">
          <p className="text-muted-foreground text-lg">{t('features.editor.errors.noAccess')}</p>
        </CardContent>
      </Card>
    );
  }

  const canSaveVersion =
    showTopToolbar && capabilities.versioning && !plateReadOnly && !isAmendmentEventPhase;

  return (
    <DocumentEditorSurface
      compact={compactToolbarSpacing}
      tutorialAnchor={entityType === 'amendment' ? 'amendment-text-editor' : undefined}
      toolbar={
        showTopToolbar ? (
          <>
            {/* Share Button */}
            {capabilities.sharing && (
              <ShareButton
                data-action-id="editor.shell.share.open"
                url={`/${entityType}/${entityId}`}
                title={title}
                description={entity.metadata?.amendmentCode || ''}
              />
            )}

            {/* Version Control */}
            {canSaveVersion && userId && contentEntityId && (
              <VersionControl
                entityType={entityType}
                entityId={contentEntityId}
                currentContent={getLatestContent}
                currentUserId={userId}
                onRestoreVersion={restoreVersion}
                amendmentId={amendmentId}
                amendmentTitle={amendmentTitle}
              />
            )}

            {/* Suggestion View Toggle (visible in suggest/vote modes) */}
            {(mode === 'suggest_internal' ||
              mode === 'suggest_event' ||
              mode === 'vote_internal' ||
              mode === 'event_final_closing_vote') &&
              discussions.length > 0 && (
                <SuggestionViewToggle
                  discussions={discussions}
                  selectedCrIds={selectedCrIds}
                  onSelectedCrIdsChange={setSelectedCrIds}
                />
              )}

            {/* Invite Collaborators */}
            {capabilities.invites && userId && !readOnly && (
              <InviteCollaboratorDialog
                entityType={entityType}
                entityId={contentEntityId}
                currentUserId={userId}
                entityTitle={title}
                existingCollaboratorIds={existingCollaboratorIds}
              />
            )}

            {statusBadgeLabel ? (
              <BadgeControl variant="outline">
                {entityType === 'amendment' && isEditingMode(statusBadgeLabel)
                  ? getEditingModeOption(statusBadgeLabel, t).label
                  : statusBadgeLabel}
              </BadgeControl>
            ) : null}
          </>
        ) : undefined
      }
      heading={
        <EditorHeader
          title={title}
          onTitleChange={setTitle}
          isEditingTitle={isEditingTitle}
          setIsEditingTitle={setIsEditingTitle}
          canEditTitle={!readOnly && (!isAmendmentEventPhase || isOwnerOrCollaborator)}
          isSavingTitle={isSavingTitle}
          saveStatus={saveStatus}
          hasUnsavedChanges={hasUnsavedChanges}
          canSaveVersion={Boolean(canSaveVersion && userId && contentEntityId)}
          presenceSlot={
            <OnlineCollaboratorAvatars
              collaborators={entity.collaborators}
              onlinePeerMap={onlinePeerMap}
              activeCursorUserIds={activeCursorUserIds}
              currentUserId={userId}
              presenceColorByUserId={presenceColorByUserId}
              enabled={capabilities.presence}
            />
          }
        />
      }
      description={t('features.editor.description')}
      metadata={
        <>
          {entity.metadata?.amendmentCode && (
            <BadgeControl variant="secondary" textStyle="mono">
              {entity.metadata.amendmentCode}
            </BadgeControl>
          )}
          {entity.metadata?.blogUpvotes !== undefined && (
            <span className="text-muted-foreground">
              {entity.metadata.blogUpvotes} {t('features.editor.metadata.upvotes')}
            </span>
          )}
        </>
      }
    >
      <div
        ref={changeRequestMotionScopeRef}
        className={cn(
          'min-h-[min(60vh,600px)]',
          enableChangeRequestLoadMotion && 'change-request-load-motion'
        )}
        data-change-request-motion-ready={enableChangeRequestLoadMotion ? 'false' : undefined}
        data-change-request-motion-complete={enableChangeRequestLoadMotion ? 'false' : undefined}
      >
        <PlateEditor
          key={contentEntityId}
          value={content}
          onChange={setContent}
          editorClassName={documentEditorContentClass}
          documentId={contentEntityId}
          documentTitle={title}
          currentMode={mode}
          modeDisabledReasons={modeDisabledReasons}
          onModeChange={setMode}
          isOwnerOrCollaborator={!plateReadOnly && !isAmendmentEventPhase && isOwnerOrCollaborator}
          readOnly={plateReadOnly}
          currentUser={
            currentUser
              ? {
                  id: currentUser.id,
                  name: currentUser.name,
                  avatar: currentUser.avatarUrl,
                }
              : undefined
          }
          users={editorUsers}
          discussions={discussions}
          onDiscussionsChange={plateReadOnly ? undefined : setDiscussions}
          onEventSuggestionConfirm={canWriteEventSuggestion ? onEventSuggestionConfirm : undefined}
          onEventSuggestionCancel={canWriteEventSuggestion ? onEventSuggestionCancel : undefined}
          onSuggestionAccepted={
            !isAmendmentEventPhase && canManageChangeRequestVotes ? onSuggestionAccepted : undefined
          }
          onSuggestionDeclined={
            !isAmendmentEventPhase && canManageChangeRequestVotes ? onSuggestionDeclined : undefined
          }
          onVoteAccept={canVoteOnChangeRequests ? onVoteAccept : undefined}
          onVoteReject={canVoteOnChangeRequests ? onVoteReject : undefined}
          onVoteAbstain={canVoteOnChangeRequests ? onVoteAbstain : undefined}
          onFinalizeInternalVote={canManageChangeRequestVotes ? onFinalizeInternalVote : undefined}
          selectedCrIds={selectedCrIds}
          onSelectedCrIdsChange={setSelectedCrIds}
          remoteCursors={{
            entityId: contentEntityId,
            userId,
            userName: currentUser?.name || 'Anonymous',
            userColor,
            enabled: capabilities.presence,
            onActiveCursorsChange: setActiveCursorUserIds,
          }}
          datasetContext={{
            defaultGroupId: entity.metadata?.groupId ?? null,
            defaultGroupName: entity.metadata?.groupName ?? null,
            canViewDatasets: entity.metadata?.canViewDatasets ?? false,
            canManageDatasets: entity.metadata?.canManageDatasets ?? false,
            canUploadDatasets:
              entityType === 'amendment' &&
              !plateReadOnly &&
              !isAmendmentEventPhase &&
              isOwnerOrCollaborator,
          }}
        />
      </div>
    </DocumentEditorSurface>
  );
}
