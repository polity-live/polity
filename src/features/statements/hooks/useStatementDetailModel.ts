import { differenceInMinutes, format, formatDistanceToNow } from 'date-fns';
import { de, enUS } from 'date-fns/locale';

import { extractHashtagTags } from '@/zero/common/hashtagHelpers';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { useStatementDetail } from './useStatementDetail';
import { useStatementEditDialog } from './useStatementEditDialog';
import {
  getStatementHeadline,
  hasStatementContent,
  isStatementExpired,
} from '@/zero/statements/content';
import type { StatementSurveyEdit } from '@/zero/statements/schema';

interface UseStatementDetailModelOptions {
  statementId: string;
}

export function useStatementDetailModel({ statementId }: UseStatementDetailModelOptions) {
  const { t } = useTranslation();
  const editDialog = useStatementEditDialog();
  const detail = useStatementDetail({ id: statementId });

  if (detail.isLoading) {
    return {
      status: 'loading' as const,
      labels: {
        loading: t('features.statements.detail.loading'),
      },
    };
  }

  if (!detail.statement) {
    return {
      status: 'not-found' as const,
      labels: {
        notFound: t('features.statements.detail.notFound'),
        notFoundDescription: t('features.statements.detail.notFoundDescription'),
      },
    };
  }

  if (!detail.canAccess) {
    return {
      status: 'access-denied' as const,
    };
  }

  const statement = detail.statement;
  const author = statement.user;
  const group = statement.group;
  const hashtags = extractHashtagTags(statement.statement_hashtags);
  const authorName = author
    ? `${author.first_name ?? ''} ${author.last_name ?? ''}`.trim() || author.handle || 'Unknown'
    : 'Unknown';

  const locale = t('locale') === 'de' ? de : enUS;
  const createdAt = statement.created_at ? new Date(statement.created_at) : null;
  const timeDisplay = (() => {
    if (!createdAt) return null;
    const minutesAgo = differenceInMinutes(new Date(), createdAt);
    if (minutesAgo < 30) return formatDistanceToNow(createdAt, { addSuffix: true, locale });
    return format(createdAt, 'PPp', { locale });
  })();

  const handlePrepareEdit = () => {
    editDialog.prepareEdit({
      title: statement.title,
      text: statement.text,
      imageUrl: statement.image_url,
      isStory: statement.is_story,
      videoUrl: statement.video_url,
      visibility: statement.visibility,
      survey: detail.survey,
    });
    detail.handleEditOpen();
  };

  const handleConfirmDelete = async () => {
    editDialog.setDeleteOpen(false);
    await detail.handleDelete();
  };

  const handleAddSurveyOption = () => {
    editDialog.setEditSurveyOptions([...editDialog.editSurveyOptions, '']);
  };

  const handleSurveyOptionChange = (index: number, value: string) => {
    const nextOptions = [...editDialog.editSurveyOptions];
    nextOptions[index] = value;
    editDialog.setEditSurveyOptions(nextOptions);
  };

  const { originalSurvey, surveyRemoved, editSurveyDuration } = editDialog;
  const question = editDialog.editSurveyQuestion.trim();
  const options = editDialog.editSurveyOptions.map(option => option.trim()).filter(Boolean);
  const previousOptions = originalSurvey?.options ?? [];
  const hasSurveyChanges =
    question !== (originalSurvey?.question.trim() ?? '') ||
    options.length !== previousOptions.length ||
    options.some((option, index) => option !== previousOptions[index]?.label.trim());
  const validDuration =
    editSurveyDuration === ''
      ? Boolean(originalSurvey)
      : Number.isInteger(editSurveyDuration) &&
        editSurveyDuration >= 1 &&
        editSurveyDuration <= 168;
  const validSurvey =
    surveyRemoved ||
    (!hasSurveyChanges && (!originalSurvey || validDuration)) ||
    (Boolean(question) && options.length >= 2 && validDuration);
  const canSaveEdit =
    !detail.isSavingEdit &&
    validSurvey &&
    hasStatementContent({
      title: editDialog.editTitle,
      text: editDialog.editText,
      image_url: editDialog.editImageUrl,
      video_url: editDialog.editVideoUrl,
    });

  const handleSaveEdit = async () => {
    if (!canSaveEdit) return;
    let survey: StatementSurveyEdit | undefined;
    const newDeadline =
      editSurveyDuration === '' ? undefined : Date.now() + editSurveyDuration * 60 * 60 * 1000;
    if (originalSurvey && surveyRemoved) {
      survey = { kind: 'remove', previousId: originalSurvey.id };
    } else if (hasSurveyChanges) {
      const endsAt = newDeadline ?? originalSurvey?.ends_at;
      if (endsAt === undefined) return;
      survey = {
        kind: 'replace',
        previousId: originalSurvey?.id ?? null,
        id: crypto.randomUUID(),
        question,
        endsAt,
        options: options.map(label => ({ id: crypto.randomUUID(), label })),
      };
    } else if (originalSurvey && newDeadline !== undefined) {
      survey = { kind: 'deadline', previousId: originalSurvey.id, endsAt: newDeadline };
    }

    await detail.handleUpdate(editDialog.editText.trim() || null, {
      imageUrl: editDialog.editImageUrl || null,
      isStory: editDialog.editIsStory,
      title: editDialog.editTitle.trim() || null,
      videoUrl: editDialog.editVideoUrl || null,
      visibility: editDialog.editVisibility,
      ...(survey && { survey }),
    });
  };

  return {
    status: 'ready' as const,
    author,
    authorName,
    comments: detail.comments,
    computedCommentCount: detail.computedCommentCount,
    computedDownvotes: detail.computedDownvotes,
    computedUpvotes: detail.computedUpvotes,
    isVotePending: detail.isVotePending,
    currentVoteValue: detail.currentVoteValue,
    editDialog,
    group,
    hashtags,
    isEditOpen: detail.isEditOpen,
    isOwner: detail.isOwner,
    labels: {
      addOption: t('features.statements.survey.addOption'),
      addSurvey: t('features.statements.survey.addSurvey'),
      authorByline: t('features.statements.view.by', { author: authorName }),
      cancel: t('common.actions.cancel'),
      charsRemaining: t('features.statements.charsRemaining', {
        count: 280 - editDialog.editText.length,
      }),
      comments: t('features.statements.comments.title'),
      delete: t('common.actions.delete'),
      deleteAction: t('features.statements.actions.delete'),
      deleteConfirmDescription: t('features.statements.actions.deleteConfirmDescription'),
      deleteConfirmTitle: t('features.statements.actions.deleteConfirmTitle'),
      duration: t('features.statements.survey.duration'),
      editDeadline: t('features.statements.survey.editDeadline'),
      keepDeadline: t('features.statements.survey.keepDeadline'),
      edit: t('features.statements.actions.edit'),
      formText: t('features.statements.form.text'),
      formTitle: t('features.statements.form.title', 'Headline'),
      option: t('features.statements.survey.option'),
      question: t('features.statements.survey.question'),
      removeSurvey: t('features.statements.survey.remove'),
      surveyRemovedOnSave: t('features.statements.survey.removedOnSave'),
      undoSurveyRemoval: t('features.statements.survey.undoRemoval'),
      surveyVotesReset: t('features.statements.survey.votesReset'),
      surveyInvalid: t('features.statements.survey.invalidEdit'),
      save: t('common.actions.save'),
      storyDescription: t(
        'features.statements.story.description',
        'Publicly visible for 24 hours, then kept in your archive.'
      ),
      storyLabel: t('features.statements.story.label', 'Story'),
      storyExpired: t('features.statements.story.expired', 'Story expired'),
    },
    canSaveEdit,
    validSurvey,
    surveyVotesWillReset: Boolean(originalSurvey && hasSurveyChanges),
    displayTitle: getStatementHeadline(statement),
    isExpiredStory: isStatementExpired(statement),
    statement,
    statementId,
    survey: detail.survey,
    isSurveyVotePending: detail.isSurveyVotePending,
    timeDisplay,
    userId: detail.userId,
    onAddComment: detail.handleAddComment,
    onAddSurveyOption: handleAddSurveyOption,
    onCloseEdit: detail.handleEditClose,
    onCommentVote: detail.handleCommentVote,
    onConfirmDelete: handleConfirmDelete,
    onDeleteOpenChange: editDialog.setDeleteOpen,
    onPrepareEdit: handlePrepareEdit,
    onRemoveSurvey: () => editDialog.setSurveyRemoved(true),
    onUndoSurveyRemoval: () => editDialog.setSurveyRemoved(false),
    onSaveEdit: handleSaveEdit,
    onSurveyDurationChange: editDialog.setEditSurveyDuration,
    onSurveyOptionChange: handleSurveyOptionChange,
    onSurveyQuestionChange: editDialog.setEditSurveyQuestion,
    onSurveyRetract: detail.handleSurveyRetract,
    onSurveyVote: detail.handleSurveyVote,
    onUpdateEditImageUrl: editDialog.setEditImageUrl,
    onUpdateEditIsStory: editDialog.setEditIsStory,
    onUpdateEditText: editDialog.setEditText,
    onUpdateEditTitle: editDialog.setEditTitle,
    onUpdateEditVideoUrl: editDialog.setEditVideoUrl,
    onUpdateEditVisibility: editDialog.setEditVisibility,
    onVote: detail.handleVote,
  };
}

export type StatementDetailModel = ReturnType<typeof useStatementDetailModel>;
