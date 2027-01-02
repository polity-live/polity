import { ProjectContextChips } from '@/features/project-chat/ui/ProjectContextChips';
import { editorContextSchema } from '@/features/project-chat/logic/contracts';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { featureThemeClassName } from '@/features/shared/theme';
import { Avatar, AvatarFallback, AvatarImage } from '@/features/shared/ui/ui/avatar';
import { AlertCircle } from 'lucide-react';
import { MessageContent } from '@/features/messages/ui/MessageContent.tsx';
import { cn } from '@/features/shared/utils/utils';
import {
  isAssistantUser,
  resolveAssistantAvatar,
} from '@/features/assistant/logic/assistantHelpers';
import { Message } from '../types/message.types';
import { formatTime } from '../logic/messageUtils';
import { isAssistantErrorContext } from '../logic/contextAttachments';
import { AiContextCards } from './AiContextCards';
import { AiTraceDetails } from './AiTraceDetails';
import type { AiAttachmentEntity } from '@/lib/ai/schemas';

interface MessageBubbleProps {
  message: Message;
  isOwnMessage: boolean;
  isAssistantConversation?: boolean;
  resolveAttachmentCardData?: (entityType: AiAttachmentEntity, entityId: string) => string | null;
}

export function MessageBubble({
  message,
  isOwnMessage,
  isAssistantConversation = false,
  resolveAttachmentCardData,
}: MessageBubbleProps) {
  const { language, t } = useTranslation();
  let projectContext;
  let outcome: string | undefined;
  try {
    const project = JSON.parse(message.context_json ?? '{}').project;
    const parsed = editorContextSchema.safeParse(project?.editorContext);
    if (parsed.success) projectContext = parsed.data;
    if (['proposed', 'needs_clarification', 'failed'].includes(project?.outcome))
      outcome = project.outcome;
  } catch {
    /* Legacy context stays readable. */
  }
  const contextLabel = isAssistantUser(message.sender?.id ?? '') ? 'output' : 'input';
  const content = message.content ?? '';
  const hasContent = Boolean(content.trim());
  const isAssistantError = isAssistantErrorContext(message.context_json);
  const useFlatAssistantLayout = isAssistantConversation && !isOwnMessage && !isAssistantError;
  const senderName = [message.sender?.first_name, message.sender?.last_name]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      id={`message-${message.id}`}
      className={cn(
        'flex gap-3',
        useFlatAssistantLayout ? 'items-start' : 'items-end',
        isOwnMessage && 'flex-row-reverse'
      )}
    >
      <Avatar
        role="img"
        aria-label={senderName || t('features.messages.fallbacks.someone')}
        className="h-8 w-8 flex-shrink-0"
      >
        <AvatarImage
          src={resolveAssistantAvatar(message.sender?.id, message.sender?.avatar) ?? undefined}
          alt=""
        />
        <AvatarFallback>{message.sender?.first_name?.[0]?.toUpperCase() || 'U'}</AvatarFallback>
      </Avatar>
      <div
        className={cn(
          'space-y-2',
          useFlatAssistantLayout ? 'max-w-3xl min-w-0 flex-1 py-1' : 'max-w-[78%]'
        )}
      >
        {hasContent && (
          <div
            className={cn(
              'break-words',
              useFlatAssistantLayout ? 'px-1' : 'rounded-2xl px-4 py-2',
              !useFlatAssistantLayout &&
                (isOwnMessage
                  ? 'bg-primary text-primary-foreground'
                  : isAssistantError
                    ? featureThemeClassName('messageMessageBubbleDangerBadge')
                    : 'bg-muted')
            )}
          >
            {isAssistantError ? (
              <div className="space-y-2">
                <div className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
                  <div className="min-w-0 flex-1">
                    <MessageContent content={content} />
                  </div>
                </div>
              </div>
            ) : (
              <MessageContent
                content={content}
                hidePolityLinkPreviews={isAssistantConversation}
                renderMarkdown={contextLabel === 'output'}
              />
            )}
            <p
              className={cn(
                'mt-1 text-xs',
                isOwnMessage
                  ? 'text-primary-foreground/70'
                  : isAssistantError
                    ? featureThemeClassName('messageMessageBubbleDangerText')
                    : 'text-muted-foreground',
                useFlatAssistantLayout && 'mt-2'
              )}
            >
              {formatTime(message.created_at, language)}
            </p>
          </div>
        )}

        {projectContext?.references ? (
          <ProjectContextChips
            references={projectContext.references}
            sourceContext={projectContext}
          />
        ) : null}
        {outcome ? (
          <p role="status" className="text-sm font-medium">
            {t(`features.projectChat.context.${outcome}`)}
          </p>
        ) : null}
        <AiContextCards
          contextJson={message.context_json}
          contextLabel={contextLabel}
          resolveAttachmentCardData={resolveAttachmentCardData}
          className={cn(isOwnMessage && 'justify-self-end')}
        />
        {isAssistantConversation ? <AiTraceDetails messageId={message.id} /> : null}

        {!hasContent && (
          <p className={cn('text-muted-foreground px-1 text-xs', isOwnMessage && 'text-right')}>
            {formatTime(message.created_at, language)}
          </p>
        )}
      </div>
    </div>
  );
}
