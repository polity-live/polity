'use client';

import type { useDiscussionComposer } from '@/features/shared/hooks/useDiscussionComposer';
import { translate as translateText } from '@/features/shared/hooks/use-translation';
import { useCommentInputController } from '@/features/shared/hooks/useCommentInputController';
import { CommentInputView } from './CommentInputView';

interface CommentInputProps {
  onSubmit: (text: string) => Promise<void>;
  placeholder?: string;
  replyTo?: string;
  onCancelReply?: () => void;
  isSubmitting?: boolean;
  composer?: ReturnType<typeof useDiscussionComposer>;
  className?: string;
}

export function CommentInput({
  onSubmit,
  placeholder = translateText('generated.inline.0146_write_a_comment_7b01f9dc'),
  replyTo,
  onCancelReply,
  isSubmitting: isSubmittingProp = false,
  composer,
  className,
}: CommentInputProps) {
  return (
    <CommentInputView
      composer={composer}
      placeholder={placeholder}
      replyTo={replyTo}
      onCancelReply={onCancelReply}
      className={className}
      {...useCommentInputController({
        onSubmit,
        initialText: composer?.draft,
        isSubmitting: isSubmittingProp,
      })}
    />
  );
}
