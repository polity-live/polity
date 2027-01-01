import { useId } from 'react';
import { featureThemeClassName } from '@/features/shared/theme';
import { Link } from '@tanstack/react-router';
import { MessageSquare, Pencil, Trash2, Users } from 'lucide-react';

import { AccessDenied } from '@/features/auth/ui/AccessDenied';
import { VisibilityInput } from '@/features/create/ui/inputs/VisibilityInput';
import { StatementStoryToggle } from '@/features/create/ui/inputs/StatementStoryToggle';
import { MediaUpload } from '@/features/file-upload/ui/MediaUpload';
import type { StatementDetailModel } from '@/features/statements/hooks/useStatementDetailModel';
import { ShareButton } from '@/features/shared/ui/action-buttons/ShareButton';
import { CommentThread } from '@/features/shared/ui/comments';
import { ScrollableAlertDialogContent } from '@/features/shared/ui/dialog';
import { PageSkeleton } from '@/features/shared/ui/feedback';
import { FormControlInput, FormControlLabel, FormControlTextarea } from '@/features/shared/ui/form';
import { BadgeControl } from '@/features/shared/ui/status';
import { UserIdentityLink } from '@/features/shared/ui/UserIdentityLink';
import { Button } from '@/features/shared/ui/ui/button';
import { Card } from '@/features/shared/ui/ui/card';
import { Avatar, AvatarFallback, AvatarImage } from '@/features/shared/ui/ui/avatar';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/features/shared/ui/ui/alert-dialog';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/features/shared/ui/ui/dialog';
import { VoteButtons } from '@/features/shared/ui/voting/VoteButtons';
import { PageWrapper } from '@/layout/page-wrapper';
import { StatementMediaDisplay } from './StatementMediaDisplay';
import { StatementSurvey } from './StatementSurvey';
import { StatementTextRenderer } from './StatementTextRenderer';

interface StatementDetailProps {
  model: StatementDetailModel;
}

export function StatementDetail({ model }: StatementDetailProps) {
  const headlineId = useId();
  const textId = useId();
  const surveyDurationId = useId();

  if (model.status === 'loading') {
    return (
      <PageWrapper>
        <PageSkeleton />
      </PageWrapper>
    );
  }

  if (model.status === 'not-found') {
    return (
      <PageWrapper>
        <div className="py-12 text-center">
          <h1 className="mb-4 text-2xl font-bold">{model.labels.notFound}</h1>
          <p className="text-muted-foreground">{model.labels.notFoundDescription}</p>
        </div>
      </PageWrapper>
    );
  }

  if (model.status === 'access-denied') {
    return (
      <PageWrapper>
        <AccessDenied />
      </PageWrapper>
    );
  }

  const {
    author,
    computedCommentCount,
    computedDownvotes,
    computedUpvotes,
    currentVoteValue,
    editDialog,
    group,
    hashtags,
    labels,
    statement,
    statementId,
    survey,
    timeDisplay,
    userId,
  } = model;
  const authorId = author?.id ?? statement.user_id;

  return (
    <PageWrapper>
      <div className="mx-auto max-w-3xl">
        <Card surface="canvas">
          <div className="flex">
            <div className="bg-muted/30 flex shrink-0 flex-col items-center px-2 py-4">
              <VoteButtons
                upvotes={computedUpvotes}
                downvotes={computedDownvotes}
                userVote={currentVoteValue}
                onVote={model.onVote}
                isPending={model.isVotePending}
              />
            </div>

            <div className="min-w-0 flex-1 p-4 [overflow-wrap:anywhere]">
              <div className="text-muted-foreground mb-2 flex flex-wrap items-center gap-1.5 text-xs">
                {group ? (
                  <Link
                    to="/group/$id"
                    params={{ id: group.id }}
                    className="text-foreground flex items-center gap-1 font-semibold hover:underline"
                  >
                    <Avatar className="h-4 w-4 shrink-0 rounded-md">
                      <AvatarImage src={group.image_url ?? undefined} alt={group.name ?? ''} />
                      <AvatarFallback
                        className={`${featureThemeClassName(
                          'editorInviteCollaboratorDialogThemedText'
                        )} rounded-md`}
                      >
                        <Users className="h-2.5 w-2.5" />
                      </AvatarFallback>
                    </Avatar>
                    {group.name}
                  </Link>
                ) : null}
                {group ? <span>·</span> : null}
                <UserIdentityLink
                  data-action-id="statements.detail.author.open"
                  userId={authorId}
                  avatarUrl={author?.avatar}
                  name={labels.authorByline}
                  fallbackLabel={model.authorName}
                  avatarClassName="h-4 w-4 shrink-0"
                  fallbackClassName={featureThemeClassName(
                    'editorInviteCollaboratorDialogThemedText'
                  )}
                  className="gap-1"
                />
                {timeDisplay ? (
                  <>
                    <span>·</span>
                    <span>{timeDisplay}</span>
                  </>
                ) : null}
              </div>

              <div className="mb-3 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-3xl leading-tight font-bold tracking-tight sm:text-4xl">
                    {model.displayTitle}
                  </h1>
                  {model.isExpiredStory ? (
                    <BadgeControl variant="secondary" className="text-xs">
                      {labels.storyExpired}
                    </BadgeControl>
                  ) : statement.is_story ? (
                    <BadgeControl variant="secondary" className="text-xs">
                      24h
                    </BadgeControl>
                  ) : null}
                </div>
                {statement.text ? (
                  <div className="text-lg leading-relaxed">
                    <StatementTextRenderer text={statement.text} />
                  </div>
                ) : null}
              </div>

              <StatementMediaDisplay
                imageUrl={statement.image_url}
                videoUrl={statement.video_url}
                className="mb-3"
              />

              {survey ? (
                <StatementSurvey
                  survey={{
                    id: survey.id,
                    question: survey.question,
                    ends_at: survey.ends_at,
                    options: survey.options?.map(option => ({
                      id: option.id,
                      label: option.label,
                      vote_count: option.vote_count,
                      position: option.position,
                      votes: option.votes ? [...option.votes] : undefined,
                    })),
                  }}
                  userId={userId}
                  isVotePending={model.isSurveyVotePending}
                  onVote={model.onSurveyVote}
                  onRetract={model.onSurveyRetract}
                  className="mb-3"
                />
              ) : null}

              {hashtags.length > 0 ? (
                <div className="mb-3 flex flex-wrap gap-1">
                  {hashtags.map(tag => (
                    <Link key={tag} to="/search" search={{ hashtag: tag }}>
                      <BadgeControl
                        variant="secondary"
                        className="hover:bg-secondary/80 cursor-pointer text-xs"
                      >
                        #{tag}
                      </BadgeControl>
                    </Link>
                  ))}
                </div>
              ) : null}

              <div className="border-t pt-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-muted-foreground inline-flex items-center text-xs">
                    <MessageSquare className="mr-1 h-4 w-4" />
                    {computedCommentCount} {labels.comments}
                  </span>

                  <ShareButton
                    data-action-id="statements.detail.share.open"
                    url={`${typeof window !== 'undefined' ? window.location.origin : ''}/statement/${statementId}`}
                    title={model.displayTitle}
                    variant="ghost"
                    size="sm"
                  />

                  {model.isOwner ? (
                    <>
                      <Button
                        data-action-id="statements.detail.edit.open"
                        variant="ghost"
                        size="sm"
                        className="text-muted-foreground text-xs"
                        onClick={model.onPrepareEdit}
                      >
                        <Pencil className="mr-1 h-4 w-4" />
                        {labels.edit}
                      </Button>
                      <Button
                        data-action-id="statements.detail.delete.open"
                        variant="ghost"
                        size="sm"
                        className="text-destructive text-xs"
                        onClick={() => model.onDeleteOpenChange(true)}
                      >
                        <Trash2 className="mr-1 h-4 w-4" />
                        {labels.deleteAction}
                      </Button>
                    </>
                  ) : null}
                </div>
              </div>
            </div>
          </div>
        </Card>

        <div className="mt-6">
          <CommentThread
            comments={model.comments}
            currentUserId={userId}
            onAddComment={model.onAddComment}
            onVote={model.onCommentVote}
            linkAuthors
            hideHeader
          />
        </div>
      </div>

      <AlertDialog open={editDialog.deleteOpen} onOpenChange={model.onDeleteOpenChange}>
        <ScrollableAlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{labels.deleteConfirmTitle}</AlertDialogTitle>
            <AlertDialogDescription>{labels.deleteConfirmDescription}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{labels.cancel}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              data-action-id="statements.detail.delete.confirm"
              onClick={model.onConfirmDelete}
            >
              {labels.delete}
            </AlertDialogAction>
          </AlertDialogFooter>
        </ScrollableAlertDialogContent>
      </AlertDialog>

      <Dialog
        open={model.isEditOpen}
        onOpenChange={open => {
          if (!open) model.onCloseEdit();
        }}
      >
        <DialogContent
          presentation="fullscreen"
          className="bg-background !fixed !inset-0 !top-0 !left-0 flex !h-dvh !max-h-dvh !w-screen !max-w-none !translate-x-0 !translate-y-0 flex-col gap-0 overflow-hidden !rounded-none !border-0 !p-0"
          style={{
            inset: 0,
            width: '100vw',
            maxWidth: 'none',
            height: '100dvh',
            maxHeight: '100dvh',
            transform: 'none',
          }}
        >
          <DialogHeader className="shrink-0 border-b px-4 py-4 pr-14 sm:px-6">
            <DialogTitle>{labels.edit}</DialogTitle>
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6">
            <div className="mx-auto w-full max-w-3xl space-y-4">
              <div>
                <FormControlLabel htmlFor={headlineId}>{labels.formTitle}</FormControlLabel>
                <FormControlInput
                  id={headlineId}
                  value={editDialog.editTitle}
                  onChange={event => model.onUpdateEditTitle(event.target.value.slice(0, 120))}
                  maxLength={120}
                />
              </div>

              <div>
                <FormControlLabel htmlFor={textId}>{labels.formText}</FormControlLabel>
                <FormControlTextarea
                  id={textId}
                  value={editDialog.editText}
                  onChange={event => model.onUpdateEditText(event.target.value.slice(0, 280))}
                  rows={4}
                  maxLength={280}
                />
                <p className="text-muted-foreground mt-1 text-right text-xs">
                  {labels.charsRemaining}
                </p>
              </div>

              <MediaUpload
                currentImage={editDialog.editImageUrl || undefined}
                onImageChange={model.onUpdateEditImageUrl}
                currentVideo={editDialog.editVideoUrl || undefined}
                onVideoChange={model.onUpdateEditVideoUrl}
                entityType="statement"
                entityId={statementId}
                exclusiveMedia
              />

              <StatementStoryToggle
                checked={editDialog.editIsStory}
                onCheckedChange={model.onUpdateEditIsStory}
                label={labels.storyLabel}
                description={labels.storyDescription}
              />

              <VisibilityInput
                value={editDialog.editVisibility}
                onChange={model.onUpdateEditVisibility}
              />

              <div className="space-y-3 py-3">
                <FormControlLabel className="text-base font-semibold">
                  {labels.addSurvey}
                </FormControlLabel>
                {editDialog.surveyRemoved ? (
                  <>
                    <p role="status" className="text-muted-foreground text-sm">
                      {labels.surveyRemovedOnSave}
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={model.onUndoSurveyRemoval}
                      data-action-id="statements.detail.survey-removal.undo"
                    >
                      {labels.undoSurveyRemoval}
                    </Button>
                  </>
                ) : (
                  <>
                    <FormControlInput
                      value={editDialog.editSurveyQuestion}
                      onChange={event => model.onSurveyQuestionChange(event.target.value)}
                      placeholder={labels.question}
                    />
                    {editDialog.editSurveyOptions.map((option, index) => (
                      <FormControlInput
                        key={index}
                        value={option}
                        onChange={event => model.onSurveyOptionChange(index, event.target.value)}
                        placeholder={`${labels.option} ${index + 1}`}
                      />
                    ))}
                    {editDialog.editSurveyOptions.length < 4 ? (
                      <Button
                        data-action-id="statements.detail.survey-option.add"
                        type="button"
                        variant="link"
                        className="h-auto p-0"
                        onClick={model.onAddSurveyOption}
                      >
                        + {labels.addOption}
                      </Button>
                    ) : null}
                    <div className="space-y-2">
                      <FormControlLabel htmlFor={surveyDurationId}>
                        {editDialog.originalSurvey ? labels.editDeadline : labels.duration}
                      </FormControlLabel>
                      <FormControlInput
                        id={surveyDurationId}
                        type="number"
                        min={1}
                        max={168}
                        placeholder={editDialog.originalSurvey ? labels.keepDeadline : undefined}
                        value={editDialog.editSurveyDuration}
                        onChange={event =>
                          model.onSurveyDurationChange(
                            event.target.value === '' ? '' : event.target.valueAsNumber
                          )
                        }
                      />
                    </div>
                    {model.validSurvey === false ? (
                      <p role="status" className="text-destructive text-sm">
                        {labels.surveyInvalid}
                      </p>
                    ) : model.surveyVotesWillReset ? (
                      <p role="status" className="text-muted-foreground text-sm">
                        {labels.surveyVotesReset}
                      </p>
                    ) : null}
                    {editDialog.originalSurvey ? (
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        data-action-id="statements.detail.survey.remove"
                        onClick={model.onRemoveSurvey}
                      >
                        {labels.removeSurvey}
                      </Button>
                    ) : null}
                  </>
                )}
              </div>
            </div>
          </div>
          <DialogFooter className="bg-background shrink-0 border-t px-4 py-3 sm:px-6">
            <Button
              variant="outline"
              data-action-id="statements.detail.edit.cancel"
              onClick={model.onCloseEdit}
            >
              {labels.cancel}
            </Button>
            <Button
              disabled={!model.canSaveEdit}
              data-action-id="statements.detail.edit.save"
              onClick={model.onSaveEdit}
            >
              {labels.save}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageWrapper>
  );
}
