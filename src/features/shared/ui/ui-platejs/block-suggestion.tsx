import * as React from 'react';

import { acceptSuggestion, rejectSuggestion } from '@platejs/suggestion';
import { SuggestionPlugin } from '@platejs/suggestion/react';
import {
  CheckCircle2,
  CheckIcon,
  Clock,
  XIcon,
  Pencil,
  Check,
  X,
  MessageSquare,
} from 'lucide-react';
import type { TSuggestionElement } from 'platejs';
import { useEditorPlugin, usePluginOption } from 'platejs/react';

import { BLOCK_SUGGESTION_MARKER as BLOCK_SUGGESTION } from '@/features/change-requests/logic/suggestionBlockLabels';
import { Avatar, AvatarFallback, AvatarImage } from '@/features/shared/ui/ui/avatar.tsx';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/features/shared/ui/ui/alert-dialog.tsx';
import { Button } from '@/features/shared/ui/ui/button.tsx';
import { Input } from '@/features/shared/ui/ui/input.tsx';
import { cn } from '@/features/shared/utils/utils.ts';
import {
  getBadgeToneClasses,
  getMotionPreset,
  getSemanticToneClasses,
} from '@/features/shared/theme';
import {
  type TDiscussion,
  discussionPlugin,
} from '@/features/shared/ui/kit-platejs/discussion-plugin';
import {
  SuggestionActionsContext,
  useSuggestionCallbacks,
} from '@/features/shared/ui/kit-platejs/suggestion-callbacks-context.tsx';
import { useModeContext } from '@/features/shared/ui/kit-platejs/mode-context.tsx';

import { Comment, CommentCreateForm } from './comment.tsx';
import type { ResolvedSuggestion } from './use-resolve-suggestion';
import {
  translate as translateText,
  useTranslation,
} from '@/features/shared/hooks/use-translation';
import { DiscussionActionBar } from '@/features/shared/ui/comments/DiscussionActions';
import { DiscussionTimestamp } from '@/features/shared/ui/comments/DiscussionTimestamp';

export type { ResolvedSuggestion } from './use-resolve-suggestion';

// Import VoteControls interface to pass the required props
export interface BlockSuggestionVoteProps {
  changeRequestId: string;
  currentUserId: string;
  votes: {
    id: string;
    vote: string;
    createdAt: number;
    voter: {
      id: string;
      user?: {
        name?: string;
        avatar?: string;
      };
    };
  }[];
  collaborators: {
    id: string;
    user: {
      id: string;
      user?: {
        name?: string;
        avatar?: string;
      };
    };
  }[];
  status: string;
  amendmentId: string;
  documentId: string;
  suggestionData?: {
    crId: string;
    description: string;
    proposedChange: string;
    justification: string;
    userId: string;
    createdAt: number;
  };
  onVoteComplete?: () => void;
}

export function BlockSuggestion({ element }: { element: TSuggestionElement }) {
  const suggestionData = element.suggestion;

  if (suggestionData?.isLineBreak) return null;

  const isRemove = suggestionData?.type === 'remove';
  const insertTone = getSemanticToneClasses('success');
  const removeTone = getSemanticToneClasses('danger');
  const tone = isRemove ? removeTone : insertTone;

  return (
    <div
      className={cn(
        'pointer-events-none absolute inset-0 z-1 border-2 transition-opacity',
        getMotionPreset('colors'),
        tone.border
      )}
      contentEditable={false}
    >
      <div
        aria-hidden
        className={cn(
          'absolute inset-0 opacity-40',
          isRemove ? 'bg-[var(--badge-danger-bg)]' : 'bg-[var(--badge-success-bg)]'
        )}
      />
    </div>
  );
}

/**
 * Wrapper around BlockSuggestion that filters by selected CR.
 * Used in `belowRootNodes` render where hooks are available.
 */
export function FilteredBlockSuggestion({ element }: { element: TSuggestionElement }) {
  const { selectedCrIds } = useModeContext();
  const discussions = usePluginOption(discussionPlugin, 'discussions');

  const suggestionId = element.suggestion?.id;
  const blockCrId = discussions?.find(
    (d: { id: string; crId?: string }) => d.id === suggestionId
  )?.crId;
  const isFilteredOut = selectedCrIds != null && blockCrId != null && !selectedCrIds.has(blockCrId);

  if (isFilteredOut) return null;

  return <BlockSuggestion element={element} />;
}

export function BlockSuggestionCard({
  idx,
  isLast,
  suggestion,
}: {
  idx: number;
  isLast: boolean;
  suggestion: ResolvedSuggestion;
}) {
  const { t } = useTranslation();
  const { api, editor } = useEditorPlugin(SuggestionPlugin);
  const renderActions = React.useContext(SuggestionActionsContext);
  const {
    onSuggestionAccepted,
    onSuggestionDeclined,
    onFinalizeInternalVote,
    onVoteAccept,
    onVoteReject,
    onVoteAbstain,
    onEventSuggestionConfirm,
    onEventSuggestionCancel,
  } = useSuggestionCallbacks();
  const { currentMode, isOwnerOrCollaborator } = useModeContext(); // Get current editing mode
  // documentId is not used, removed to fix eslint error
  const userInfo = usePluginOption(discussionPlugin, 'user', suggestion.userId);
  const currentUserId = usePluginOption(discussionPlugin, 'currentUserId');

  // Check if current user has already voted
  const currentUserVote = suggestion.votes?.find(
    (v: { voterId?: string }) => v.voterId === currentUserId
  );
  const hasVoted = !!currentUserVote;
  const acceptVotes =
    suggestion.votesFor ?? suggestion.votes?.filter(vote => vote.vote === 'accept').length ?? 0;
  const rejectVotes =
    suggestion.votesAgainst ?? suggestion.votes?.filter(vote => vote.vote === 'reject').length ?? 0;
  const abstainVotes =
    suggestion.votesAbstain ??
    suggestion.votes?.filter(vote => vote.vote === 'abstain').length ??
    0;
  const totalVotes = acceptVotes + rejectVotes + abstainVotes;
  const [nowMs, setNowMs] = React.useState(() => Date.now());
  const remainingMs =
    typeof suggestion.votingDeadline === 'number' ? suggestion.votingDeadline - nowMs : null;
  const remainingMinutes =
    remainingMs !== null && remainingMs > 0 ? Math.ceil(remainingMs / 60_000) : 0;
  const canFinalizeInternalVote =
    currentMode === 'vote_internal' &&
    isOwnerOrCollaborator &&
    suggestion.votingStatus !== 'completed' &&
    Boolean(suggestion.changeRequestEntityId) &&
    Boolean(onFinalizeInternalVote);
  const isCompletedSuggestion =
    suggestion.votingStatus === 'completed' ||
    ['accepted', 'approved', 'rejected', 'declined'].includes(suggestion.changeRequestStatus ?? '');
  const canVoteOnSuggestion =
    !isCompletedSuggestion && Boolean(onVoteAccept && onVoteReject && onVoteAbstain);
  const projectedOutcome = t(
    acceptVotes > rejectVotes
      ? 'plateJs.blockSuggestion.outcomeAccepted'
      : 'plateJs.blockSuggestion.outcomeRejected'
  );
  const isEventSuggestionMode = currentMode === 'suggest_event';
  const isConfirmedEventSuggestion =
    suggestion.confirmationStatus === 'confirmed' || suggestion.changeRequestStatus === 'open';
  const isPendingEventSuggestion = isEventSuggestionMode && !isConfirmedEventSuggestion;
  const isPendingEventSuggestionAuthor =
    isPendingEventSuggestion && currentUserId === suggestion.userId;
  const [pendingEventAction, setPendingEventAction] = React.useState<'confirm' | 'cancel' | null>(
    null
  );

  React.useEffect(() => {
    if (currentMode !== 'vote_internal' || typeof suggestion.votingDeadline !== 'number') return;
    const interval = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(interval);
  }, [currentMode, suggestion.votingDeadline]);

  const [editingTitle, setEditingTitle] = React.useState(false);
  const [titleValue, setTitleValue] = React.useState(suggestion.title || '');
  const [isCommenting, setIsCommenting] = React.useState(false);

  // Sync titleValue with suggestion.title when it changes
  React.useEffect(() => {
    setTitleValue(suggestion.title || '');
  }, [suggestion.title]);

  const handleSaveTitle = () => {
    // Update the suggestion title in the discussions state (so it gets saved to DB)
    // Important: The discussion ID is stored in keyId, not suggestionId!
    const discussionId = suggestion.keyId.replace('suggestion_', '');

    const currentDiscussions = editor.getOption(discussionPlugin, 'discussions') || [];

    // Check if discussion exists
    const existingDiscussion = currentDiscussions.find((d: TDiscussion) => d.id === discussionId);

    if (existingDiscussion) {
      // Update existing discussion
      const updatedDiscussions = currentDiscussions.map((d: TDiscussion) => {
        if (d.id === discussionId) {
          return { ...d, title: titleValue };
        }
        return d;
      });
      editor.setOption(discussionPlugin, 'discussions', updatedDiscussions);
    } else {
      // Create new discussion if it doesn't exist (for suggestions without comments yet)
      const newDiscussion: TDiscussion = {
        id: discussionId,
        comments: [],
        createdAt: suggestion.createdAt,
        isResolved: false,
        userId: suggestion.userId,
        title: titleValue,
      };
      editor.setOption(discussionPlugin, 'discussions', [...currentDiscussions, newDiscussion]);
    }

    setEditingTitle(false);
  };

  const handleCancelEdit = () => {
    setTitleValue(suggestion.title || '');
    setEditingTitle(false);
  };

  const accept = (suggestion: ResolvedSuggestion) => {
    api.suggestion.withoutSuggestions(() => {
      acceptSuggestion(editor, suggestion);
    });

    // The only caller is rendered behind the onSuggestionAccepted guard below.
    (onSuggestionAccepted as NonNullable<typeof onSuggestionAccepted>)(suggestion);
  };

  const reject = (suggestion: ResolvedSuggestion) => {
    api.suggestion.withoutSuggestions(() => {
      rejectSuggestion(editor, suggestion);
    });

    // The only caller is rendered behind the onSuggestionDeclined guard below.
    (onSuggestionDeclined as NonNullable<typeof onSuggestionDeclined>)(suggestion);
  };

  const suggestionText2Array = (text: string) => {
    if (text === BLOCK_SUGGESTION) return [t('plateJs.blockSuggestion.lineBreaks')];

    return text.split(BLOCK_SUGGESTION).filter(Boolean);
  };

  const [editingId, setEditingId] = React.useState<string | null>(null);

  const handleConfirmPendingEventSuggestion = async () => {
    if (!onEventSuggestionConfirm) return;
    setPendingEventAction('confirm');
    try {
      await onEventSuggestionConfirm(suggestion);
    } finally {
      setPendingEventAction(null);
    }
  };

  const handleCancelPendingEventSuggestion = async () => {
    if (!onEventSuggestionCancel) return;
    setPendingEventAction('cancel');
    try {
      await onEventSuggestionCancel(suggestion);
    } catch {
      return;
    } finally {
      setPendingEventAction(null);
    }
  };

  return (
    <div key={`${suggestion.suggestionId}-${idx}`} className="relative">
      <div className="flex flex-col p-4">
        <div className="relative flex items-center">
          {/* Replace to your own backend or refer to potion */}
          <Avatar className="size-5">
            <AvatarImage alt={userInfo?.name} src={userInfo?.avatarUrl} />
            <AvatarFallback>{userInfo?.name?.[0]}</AvatarFallback>
          </Avatar>
          <h4 className="mx-2 text-sm leading-none font-semibold">{userInfo?.name}</h4>
          <div className="text-muted-foreground/80 text-xs leading-none">
            <DiscussionTimestamp value={suggestion.createdAt} />
          </div>
          {currentMode === 'suggest_internal' && onSuggestionAccepted && onSuggestionDeclined && (
            <div className="ml-auto flex shrink-0 gap-2 pl-2">
              <Button
                variant="ghost"
                className="text-muted-foreground size-7 p-1"
                aria-label={translateText('generated.inline.0121_accept_bb54db51', 'Accept')}
                onClick={() => accept(suggestion)}
              >
                <CheckIcon className="size-4" />
              </Button>

              <Button
                variant="ghost"
                className="text-muted-foreground size-7 p-1"
                aria-label={translateText('generated.inline.1142_reject_2b03b592', 'Reject')}
                onClick={() => reject(suggestion)}
              >
                <XIcon className="size-4" />
              </Button>
            </div>
          )}
        </div>

        {/* Suggestion Title */}
        <div className="mt-2 mb-3 flex items-center gap-2">
          {editingTitle ? (
            <div className="flex flex-1 items-center gap-2">
              <Input
                value={titleValue}
                onChange={e => setTitleValue(e.target.value)}
                placeholder={translateText('generated.inline.1140_enter_suggestion_title_cb611d14')}
                className="h-8 text-sm"
                autoFocus
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    handleSaveTitle();
                  } else if (e.key === 'Escape') {
                    handleCancelEdit();
                  }
                }}
              />
              <Button
                size="sm"
                variant="ghost"
                className="h-7 w-7 p-0"
                aria-label={translateText('common.actions.save', 'Save')}
                onClick={handleSaveTitle}
              >
                <Check className="h-3 w-3" />
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-7 w-7 p-0"
                aria-label={translateText('common.actions.cancel', 'Cancel')}
                onClick={handleCancelEdit}
              >
                <X className="h-3 w-3" />
              </Button>
            </div>
          ) : (
            <div className="flex flex-1 flex-col gap-2 rounded-md border bg-[var(--surface)] px-3 py-2">
              <div className="flex items-center gap-2">
                {/* Display suggestion ID if available */}
                {(suggestion.displayCrId ?? suggestion.crId) && (
                  <span
                    className={cn(
                      'rounded px-2 py-1 font-mono text-xs whitespace-nowrap',
                      getBadgeToneClasses('accent')
                    )}
                  >
                    {suggestion.displayCrId ?? suggestion.crId}
                  </span>
                )}
                <span className="min-w-0 flex-1 text-sm font-semibold">
                  {suggestion.title ||
                    translateText('generated.inline.0142_untitled_suggestion_5d70b979')}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-6 w-6 shrink-0 p-0"
                  aria-label={translateText('features.editor.header.editTitle', 'Edit title')}
                  onClick={() => setEditingTitle(true)}
                >
                  <Pencil className="h-3 w-3" />
                </Button>
              </div>
              {isEventSuggestionMode && isConfirmedEventSuggestion ? (
                <span
                  className={cn(
                    'w-fit rounded px-2 py-1 text-xs font-semibold whitespace-nowrap',
                    getBadgeToneClasses('success')
                  )}
                >
                  {translateText(
                    'features.amendments.eventSuggestions.submittedVotePending',
                    'Submitted - vote pending'
                  )}
                </span>
              ) : null}
            </div>
          )}
        </div>

        <div className="relative mt-1 mb-4 pl-[32px]">
          <div className="flex flex-col gap-2">
            {suggestion.type === 'remove' && suggestion.text && (
              <React.Fragment>
                {suggestionText2Array(suggestion.text).map((text, index) => (
                  <div key={index} className="flex items-center gap-2">
                    <span className="text-muted-foreground text-sm">
                      {t('plateJs.blockSuggestion.delete')}
                    </span>

                    <span key={index} className="text-sm">
                      {text}
                    </span>
                  </div>
                ))}
              </React.Fragment>
            )}

            {suggestion.type === 'insert' && suggestion.newText && (
              <React.Fragment>
                {suggestionText2Array(suggestion.newText).map((text, index) => (
                  <div key={index} className="flex items-center gap-2">
                    <span className="text-muted-foreground text-sm">
                      {t('plateJs.blockSuggestion.add')}
                    </span>

                    <span key={index} className="text-sm">
                      {text || t('plateJs.blockSuggestion.lineBreaks')}
                    </span>
                  </div>
                ))}
              </React.Fragment>
            )}

            {suggestion.type === 'replace' && suggestion.newText && suggestion.text && (
              <div className="flex flex-col gap-2">
                {suggestionText2Array(suggestion.newText).map((text, index) => (
                  <React.Fragment key={index}>
                    <div key={index} className="flex items-start gap-2 text-[var(--badge-info-fg)]">
                      <span className="text-sm">{t('plateJs.blockSuggestion.with')}</span>
                      <span className="text-sm">
                        {text || t('plateJs.blockSuggestion.lineBreaks')}
                      </span>
                    </div>
                  </React.Fragment>
                ))}

                {suggestionText2Array(suggestion.text).map((text, index) => (
                  <React.Fragment key={index}>
                    <div key={index} className="flex items-start gap-2">
                      <span className="text-muted-foreground text-sm">
                        {index === 0
                          ? t('plateJs.blockSuggestion.replace')
                          : t('plateJs.blockSuggestion.delete')}
                      </span>
                      <span className="text-sm">
                        {text || t('plateJs.blockSuggestion.lineBreaks')}
                      </span>
                    </div>
                  </React.Fragment>
                ))}
              </div>
            )}

            {suggestion.type === 'update' && (
              <div className="flex items-center gap-2">
                <span className="text-muted-foreground text-sm">
                  {Object.keys(suggestion.properties).map(key => (
                    <span key={key}>
                      {t('plateJs.blockSuggestion.un')}
                      {key}
                    </span>
                  ))}

                  {Object.keys(suggestion.newProperties).map(key => (
                    <span key={key}>{key.charAt(0).toUpperCase() + key.slice(1)}</span>
                  ))}
                </span>
                <span className="text-sm">{suggestion.newText}</span>
              </div>
            )}
          </div>
        </div>

        <DiscussionActionBar>
          {!isCommenting ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              presentation="mutedTiny"
              className="h-7 px-2"
              onClick={() => setIsCommenting(true)}
            >
              <MessageSquare className="size-3.5" />
              {translateText('generated.inline.0396_add_comment_d89450c8')}
            </Button>
          ) : null}
        </DiscussionActionBar>
        {isCommenting ? (
          <CommentCreateForm
            discussionId={suggestion.suggestionId}
            focusOnMount
            onSubmitted={() => setIsCommenting(false)}
          />
        ) : null}

        {suggestion.comments.map((comment, index) => (
          <Comment
            key={comment.id ?? index}
            comment={comment}
            discussionLength={suggestion.comments.length}
            documentContent="__suggestion__"
            editingId={editingId}
            index={index}
            setEditingId={setEditingId}
          />
        ))}

        {renderActions?.(suggestion)}

        {isPendingEventSuggestion && (
          <div className={cn('mt-4 rounded-md border p-3 text-sm', getBadgeToneClasses('info'))}>
            <p className="font-medium">
              {translateText(
                'features.amendments.eventSuggestions.pendingTitle',
                'Soll diese Änderung eingereicht werden?'
              )}
            </p>
            <p className="text-muted-foreground mt-1 text-xs">
              {isPendingEventSuggestionAuthor
                ? translateText(
                    'features.amendments.eventSuggestions.pendingOwnDescription',
                    'Bis zur Einreichung erscheint die Änderung als ausstehend und ist nicht abstimmbar.'
                  )
                : translateText(
                    'features.amendments.eventSuggestions.pendingOtherDescription',
                    'Der Vorschlag ist sichtbar, wurde aber noch nicht eingereicht.'
                  )}
            </p>
            {isPendingEventSuggestionAuthor &&
              onEventSuggestionConfirm &&
              onEventSuggestionCancel && (
                <div className="mt-3 flex flex-wrap gap-2" data-suggestion-confirm-actions>
                  <Button
                    type="button"
                    size="sm"
                    variant="default"
                    className="h-auto min-h-8 min-w-0 flex-[1_1_6rem] whitespace-normal"
                    disabled={pendingEventAction !== null || !onEventSuggestionConfirm}
                    onClick={event => {
                      event.stopPropagation();
                      void handleConfirmPendingEventSuggestion();
                    }}
                  >
                    <CheckIcon className="mr-2 h-4 w-4" />
                    {pendingEventAction === 'confirm'
                      ? translateText('common.saving', 'Speichern...')
                      : translateText('common.actions.confirm', 'Confirm')}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-auto min-h-8 min-w-0 flex-[1_1_6rem] whitespace-normal"
                    disabled={pendingEventAction !== null}
                    onClick={event => {
                      event.stopPropagation();
                      void handleCancelPendingEventSuggestion();
                    }}
                  >
                    <XIcon className="mr-2 h-4 w-4" />
                    {pendingEventAction === 'cancel'
                      ? translateText('common.discarding', 'Verwerfen...')
                      : translateText('common.actions.cancel', 'Cancel')}
                  </Button>
                </div>
              )}
          </div>
        )}

        {(currentMode === 'vote_internal' || currentMode === 'event_final_closing_vote') && (
          <div className="mt-4 space-y-2">
            {currentMode === 'vote_internal' && (
              <div className="bg-background/70 rounded-md border p-3 text-xs">
                {suggestion.closeTrigger === 'after_minutes' && suggestion.votingDeadline ? (
                  <div className="flex items-center gap-2">
                    <Clock className="h-4 w-4" />
                    <span>
                      {remainingMs !== null && remainingMs > 0
                        ? translateText(
                            'features.amendments.voteControls.closesInMinutes',
                            { minutes: remainingMinutes },
                            `Closes in ${remainingMinutes} min`
                          )
                        : translateText(
                            'features.amendments.voteControls.deadlineExpired',
                            'Deadline expired'
                          )}
                    </span>
                  </div>
                ) : (
                  <span>
                    {translateText(
                      'features.amendments.voteControls.collaboratorsVoted',
                      {
                        voted: suggestion.votedCollaboratorCount ?? totalVotes,
                        total: suggestion.eligibleVoterCount ?? totalVotes,
                      },
                      `${suggestion.votedCollaboratorCount ?? totalVotes}/${
                        suggestion.eligibleVoterCount ?? totalVotes
                      } collaborators with vote right voted`
                    )}
                  </span>
                )}
              </div>
            )}
            {hasVoted ? (
              <div className={cn('rounded-md border p-4', getBadgeToneClasses('info'))}>
                <p className="mb-2 text-sm font-semibold">
                  {t('plateJs.blockSuggestion.voteRecorded')}
                </p>
                <div className="flex items-center gap-2">
                  <span className="text-muted-foreground text-sm">
                    {translateText('generated.inline.1141_you_voted_to_0cd82e7e')}
                  </span>
                  <span
                    className={`inline-flex items-center rounded-md px-3 py-1 text-sm font-semibold ${
                      currentUserVote?.vote === 'accept'
                        ? getBadgeToneClasses('success')
                        : currentUserVote?.vote === 'reject'
                          ? getBadgeToneClasses('danger')
                          : getBadgeToneClasses('neutral')
                    }`}
                  >
                    {currentUserVote?.vote === 'accept' && (
                      <>
                        <CheckIcon className="mr-1 h-4 w-4" />
                        {translateText('generated.inline.0121_accept_bb54db51')}
                      </>
                    )}
                    {currentUserVote?.vote === 'reject' && (
                      <>
                        <XIcon className="mr-1 h-4 w-4" />
                        {translateText('generated.inline.1142_reject_2b03b592')}
                      </>
                    )}
                    {currentUserVote?.vote === 'abstain' && 'Abstain'}
                  </span>
                </div>
                {totalVotes > 0 && (
                  <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                    <div className="bg-background/70 rounded-md border p-2">
                      <div className="text-muted-foreground">
                        {translateText('generated.inline.0121_accept_bb54db51')}
                      </div>
                      <div className="text-sm font-semibold">{acceptVotes}</div>
                    </div>
                    <div className="bg-background/70 rounded-md border p-2">
                      <div className="text-muted-foreground">
                        {translateText('generated.inline.1142_reject_2b03b592')}
                      </div>
                      <div className="text-sm font-semibold">{rejectVotes}</div>
                    </div>
                    <div className="bg-background/70 rounded-md border p-2">
                      <div className="text-muted-foreground">
                        {translateText('generated.inline.1144_abstain_bc39d849')}
                      </div>
                      <div className="text-sm font-semibold">{abstainVotes}</div>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className={cn('rounded-md border p-3', getBadgeToneClasses('info'))}>
                <p className="mb-1 text-sm font-semibold">
                  {t('plateJs.blockSuggestion.voteRequired')}
                </p>
                <p className="text-muted-foreground text-xs">
                  {translateText(
                    'generated.inline.1143_cast_your_vote_for_this_change_request_25af64e8'
                  )}
                </p>
              </div>
            )}
            {canVoteOnSuggestion && (
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="default"
                  presentation="success"
                  data-tutorial-anchor="tutorial-change-request-accept"
                  className={cn(
                    'flex-1',
                    currentUserVote?.vote === 'accept' && 'ring-ring ring-2 ring-offset-1'
                  )}
                  onClick={() => onVoteAccept?.(suggestion)}
                >
                  <CheckIcon className="mr-2 h-4 w-4" />
                  {translateText('generated.inline.0121_accept_bb54db51')}
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  className={cn(
                    'flex-1',
                    currentUserVote?.vote === 'reject' && 'ring-ring ring-2 ring-offset-1'
                  )}
                  onClick={() => onVoteReject?.(suggestion)}
                >
                  <XIcon className="mr-2 h-4 w-4" />
                  {translateText('generated.inline.1142_reject_2b03b592')}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className={cn(
                    'flex-1',
                    currentUserVote?.vote === 'abstain' && 'ring-ring ring-2 ring-offset-1'
                  )}
                  onClick={() => onVoteAbstain?.(suggestion)}
                >
                  {translateText('generated.inline.1144_abstain_bc39d849')}
                </Button>
              </div>
            )}
            {canFinalizeInternalVote && (
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button size="sm" variant="outline" className="w-full">
                    <CheckCircle2 className="mr-2 h-4 w-4" />
                    {t('plateJs.blockSuggestion.finalizeInternalVote')}
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>
                      {t('plateJs.blockSuggestion.finalizeInternalVoteTitle')}
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                      {t('plateJs.blockSuggestion.finalizeInternalVoteSummary', {
                        outcome: projectedOutcome,
                        accept: acceptVotes,
                        reject: rejectVotes,
                        abstain: abstainVotes,
                      })}
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>{t('plateJs.blockSuggestion.cancel')}</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={() => {
                        onFinalizeInternalVote?.(suggestion);
                      }}
                    >
                      {t('plateJs.blockSuggestion.finalizeInternalVote')}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            )}
          </div>
        )}
      </div>

      {!isLast && <div className="h-2" />}
    </div>
  );
}
