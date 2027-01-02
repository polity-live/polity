import type { useDiscussionComposer } from '@/features/shared/hooks/useDiscussionComposer';
import type { KeyboardEvent } from 'react';
import { Send } from 'lucide-react';

import { translate as translateText } from '@/features/shared/hooks/use-translation';
import { Button } from '@/features/shared/ui/ui/button';
import { Textarea } from '@/features/shared/ui/ui/textarea';
import { cn } from '@/features/shared/utils/utils';

interface CommentInputViewProps {
  text: string;
  setText: (text: string) => void;
  isBusy: boolean;
  onSubmit: () => void | Promise<void>;
  onKeyDown: (event: KeyboardEvent) => void;
  placeholder: string;
  replyTo?: string;
  onCancelReply?: () => void;
  composer?: ReturnType<typeof useDiscussionComposer>;
  className?: string;
}

export function CommentInputView({
  text,
  setText,
  isBusy,
  onSubmit,
  onKeyDown,
  placeholder,
  replyTo,
  onCancelReply,
  composer,
  className,
}: CommentInputViewProps) {
  return (
    <div
      data-discussion-composer
      onKeyDown={isBusy ? undefined : composer?.onKeyDown}
      className={cn('space-y-2', className)}
    >
      {replyTo && (
        <div className="text-muted-foreground flex items-center gap-2 text-sm">
          <span className="min-w-0 [overflow-wrap:anywhere]">
            {translateText('generated.inline.1112_replying_to_dc7ded47')} {replyTo}
          </span>
          <button
            type="button"
            onClick={onCancelReply}
            className="hover:text-foreground text-xs underline"
          >
            {translateText('common.actions.cancel')}
          </button>
        </div>
      )}
      <div className="flex gap-2">
        <Textarea
          ref={composer?.field}
          aria-label={placeholder}
          value={text}
          onChange={event => setText(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          rows={2}
          className="min-w-0 flex-1 resize-none"
        />
        <Button
          type="button"
          size="sm"
          onClick={onSubmit}
          disabled={!text.trim() || isBusy}
          className="shrink-0 self-end max-sm:size-11"
          aria-label={translateText('generated.inline.0398_post_comment_54cc0b90')}
        >
          <Send aria-hidden="true" className="h-4 w-4" />
        </Button>
      </div>
      <div className="flex items-center justify-between gap-2">
        <p className="text-muted-foreground text-xs">
          {text.length}{' '}
          {translateText('generated.inline.1113_characters_ctrl_enter_to_submit_ec3a274b')}
        </p>
        {!replyTo && onCancelReply ? (
          <Button variant="ghost" size="sm" onClick={onCancelReply} className="h-7">
            {translateText('common.actions.cancel')}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
