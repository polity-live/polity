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
  const lastMessageContent = lastMessage?.content ?? '';
  const unreadCount = getUnreadCount(conversation, currentUserId);
  const canDelete =
    conversation.type !== 'group' &&
    conversation.type !== 'event' &&
    typeof onDelete === 'function';

  return (
    <div className="group flex items-start gap-2">
      <Button
        data-action-id="messages.conversation.select"
        aria-pressed={isSelected}
        data-conversation-id={conversation.id}
        data-tutorial-anchor={
          conversation.tutorial_run_id ? 'tutorial-assistant-conversation' : undefined
        }
        type="button"
        variant="ghost"
        onClick={() => onSelect(conversation.id)}
        className={cn(
          'hover:bg-accent h-auto min-w-0 flex-1 items-start justify-start gap-3 rounded-lg px-0 py-3 text-left whitespace-normal transition-colors md:p-3',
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
          <div className="mb-1 flex items-start justify-between gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-1">
              {conversation.pinned && <Pin className="text-primary h-3.5 w-3.5 flex-shrink-0" />}
              <p className="truncate text-base font-semibold">{display.name}</p>
              {display.isEvent && (
                <BadgeControl variant="secondary" size="xs" className="ml-1 flex-shrink-0">
                  {display.participantCount}
                </BadgeControl>
              )}
            </div>
            {lastMessage && (
              <span className="text-muted-foreground flex-shrink-0 pt-0.5 text-xs whitespace-nowrap">
                {formatTime(lastMessage.created_at)}
              </span>
            )}
          </div>
          <div className="flex items-center justify-between gap-2">
            {lastMessage && (
              <p className="text-muted-foreground min-w-0 flex-1 truncate text-sm">
                {lastMessageContent.length > 40
                  ? `${lastMessageContent.substring(0, 40)}...`
                  : lastMessageContent}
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
        </div>
      </Button>

      {canDelete && onDelete && (
        <Button
          data-action-id="messages.conversation.delete.open"
          type="button"
          variant="ghost"
          size="icon"
          className="mt-3 h-8 w-8 flex-shrink-0 opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100"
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
