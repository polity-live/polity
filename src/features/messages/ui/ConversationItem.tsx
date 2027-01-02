import { isAssistantUser } from '@/features/assistant/logic/assistantHelpers';
import { conversationSnippet } from '../logic/conversationSnippet';
import { BadgeControl, StatusDotIndicator } from '@/features/shared/ui/status';
import { Avatar, AvatarFallback, AvatarImage } from '@/features/shared/ui/ui/avatar';
import { Button } from '@/features/shared/ui/ui/button';
import { cn } from '@/features/shared/utils/utils';
import { Pin, Trash2 } from 'lucide-react';
import { Conversation } from '../types/message.types';
import { getConversationDisplay, getUnreadCount, formatTime } from '../logic/messageUtils';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { resolveAppTutorialFixtureValue } from '@/features/app-tutorial/fixture-copy';

interface ConversationItemProps {
  conversation: Conversation;
  currentUserId?: string;
  isOnline: boolean;
  isSelected: boolean;
  onSelect: (id: string) => void;
  onDelete?: (id: string) => void;
}

export function ConversationItem({
  conversation,
  currentUserId,
  isOnline,
  isSelected,
  onSelect,
  onDelete,
}: ConversationItemProps) {
  const { language, t } = useTranslation();
  const displayConversation = resolveAppTutorialFixtureValue(conversation, {
    tutorialRunId: conversation.tutorial_run_id,
    language,
  });
  const display = getConversationDisplay(displayConversation, currentUserId);
  const lastMessage = displayConversation.messages[displayConversation.messages.length - 1];
  const lastMessageContent = conversationSnippet(
    lastMessage?.content,
    isAssistantUser(lastMessage?.sender?.id)
  );
  const unreadCount = getUnreadCount(conversation, currentUserId);
  const canDelete =
    conversation.type !== 'group' &&
    conversation.type !== 'event' &&
    typeof onDelete === 'function';

  return (
    <div className="group flex items-center gap-1">
      <Button
        data-action-id="messages.conversation.select"
        aria-pressed={isSelected}
        data-conversation-id={conversation.id}
        data-workspace-open
        data-tutorial-anchor={
          conversation.tutorial_run_id ? 'tutorial-assistant-conversation' : undefined
        }
        type="button"
        variant="ghost"
        onClick={() => onSelect(conversation.id)}
        className={cn(
          'hover:bg-accent h-auto min-w-0 flex-1 items-center justify-start gap-3 rounded-lg px-2 py-3 text-left whitespace-normal transition-colors md:p-3',
          isSelected && 'bg-[var(--ui-selection)]'
        )}
      >
        <div className="relative h-12 w-12 flex-shrink-0">
          <Avatar
            aria-hidden="true"
            data-entity-mark={display.isEvent ? 'event' : display.isCollective ? 'group' : 'user'}
            className="h-12 w-12"
          >
            <AvatarImage src={display.avatar || undefined} alt="" />
            <AvatarFallback className="rounded-[inherit]">
              {display.name?.[0]?.toUpperCase() || 'U'}
            </AvatarFallback>
          </Avatar>
          {isOnline && !display.isCollective && (
            <StatusDotIndicator
              tone="success"
              className="absolute -right-0.5 -bottom-0.5 h-3.5 w-3.5 border-2"
            />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-1">
              {conversation.pinned && <Pin className="text-primary h-3.5 w-3.5 flex-shrink-0" />}
              <p data-slot="conversation-title" className="truncate text-base font-semibold">
                {display.name}
              </p>
              {display.isEvent && (
                <BadgeControl variant="secondary" size="xs" className="ml-1 flex-shrink-0">
                  {display.participantCount}
                </BadgeControl>
              )}
            </div>
            {lastMessage && (
              <span className="text-muted-foreground flex-shrink-0 text-xs whitespace-nowrap tabular-nums">
                {formatTime(lastMessage.created_at, language)}
              </span>
            )}
          </div>
          {(lastMessageContent || unreadCount > 0) && (
            <div className="mt-1 flex items-center justify-between gap-2">
              {lastMessageContent && (
                <p className="text-muted-foreground min-w-0 flex-1 truncate text-sm font-normal">
                  {lastMessageContent}
                </p>
              )}
              {unreadCount > 0 && (
                <BadgeControl
                  variant="default"
                  className="ml-2 h-5 min-w-[20px] flex-shrink-0 rounded-md px-1.5 text-xs"
                >
                  {unreadCount > 99 ? '99+' : unreadCount}
                </BadgeControl>
              )}
            </div>
          )}
        </div>
      </Button>

      {canDelete && onDelete && (
        <Button
          data-action-id="messages.conversation.delete.open"
          type="button"
          variant="ghost"
          size="icon"
          className="size-11 flex-shrink-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 md:size-9 [@media(hover:hover)_and_(pointer:fine)]:opacity-0"
          onClick={event => {
            event.preventDefault();
            event.stopPropagation();
            onDelete(conversation.id);
          }}
          aria-label={t('features.messages.conversation.delete')}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      )}
    </div>
  );
}
