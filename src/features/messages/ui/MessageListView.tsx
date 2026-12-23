import { featureThemeClassName } from '@/features/shared/theme';
import { Card, CardContent } from '@/features/shared/ui/ui/card';
import { Button } from '@/features/shared/ui/ui/button';
import {
  AlertCircle,
  Archive,
  Check,
  ChevronDown,
  LoaderCircle,
  RotateCcw,
  Wrench,
  X,
} from 'lucide-react';
import { MessageBubble } from './MessageBubble';
import { getOtherParticipant, isConversationRequester } from '../logic/messageUtils';
import {
  useTranslation,
  translate as translateText,
} from '@/features/shared/hooks/use-translation';
import { MessageContent } from '@/features/messages/ui/MessageContent.tsx';
import { Avatar, AvatarFallback, AvatarImage } from '@/features/shared/ui/ui/avatar';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/features/shared/ui/ui/collapsible';
import {
  isAssistantConversation,
  resolveAssistantAvatar,
} from '@/features/assistant/logic/assistantHelpers';
import { rowAttributes, ZeroVirtualSpacer } from '@/features/shared/virtualization';
import { Skeleton } from '@/features/shared/ui/ui/skeleton';
import { resolveAppTutorialFixtureValue } from '@/features/app-tutorial/fixture-copy';
import type { VirtualMessageRow } from './useMessageListController';

interface StreamingAssistantMessage {
  text: string;
  isCompressing: boolean;
  isThinking: boolean;
  isToolCalling: boolean;
  toolName?: string | null;
  toolPreview?: string | null;
  errorMessage?: string | null;
  canRetry?: boolean;
  onRetry?: () => Promise<boolean>;
}

function getAssistantActivityLabel(
  message: StreamingAssistantMessage | undefined,
  t: ReturnType<typeof useTranslation>['t']
) {
  if (message?.isToolCalling) {
    return message.toolName
      ? t('features.messages.ai.toolCallingNamed', { tool: message.toolName })
      : t('features.messages.ai.toolCalling');
  }
  if (message?.isCompressing) return t('features.messages.ai.compressingHistory');
  if (message?.isThinking) return t('features.messages.ai.thinking');
  return '';
}

function retainHistoryFocus(trigger: HTMLButtonElement | null) {
  if (!trigger) return;
  return () => {
    if (trigger.ownerDocument.activeElement === trigger) {
      trigger.closest<HTMLElement>('[role="region"]')?.focus({ preventScroll: true });
    }
  };
}

export function StreamingBubble({
  streamingAssistantMessage,
  otherUser,
  hidePolityLinkPreviews,
}: {
  streamingAssistantMessage: StreamingAssistantMessage;
  otherUser: ReturnType<typeof getOtherParticipant>;
  hidePolityLinkPreviews: boolean;
}) {
  const { t } = useTranslation();
  if (!otherUser) return null;

  const activityLabel = getAssistantActivityLabel(streamingAssistantMessage, t);
  const activityIndicator = (
    <>
      {streamingAssistantMessage.isToolCalling ? (
        <Wrench className="h-4 w-4 motion-safe:animate-[wiggle_1.2s_ease-in-out_infinite]" />
      ) : streamingAssistantMessage.isCompressing ? (
        <Archive className="h-4 w-4" />
      ) : (
        <LoaderCircle className="h-4 w-4 motion-safe:animate-spin" />
      )}
      <span>{activityLabel}</span>
    </>
  );

  return (
    <div className="flex items-start gap-3">
      <Avatar
        role="img"
        aria-label={otherUser.first_name || t('features.messages.fallbacks.someone')}
        className="h-8 w-8 flex-shrink-0"
      >
        <AvatarImage
          src={resolveAssistantAvatar(otherUser.id, otherUser.avatar) ?? undefined}
          alt=""
        />
        <AvatarFallback>{otherUser.first_name?.[0]?.toUpperCase() || 'A'}</AvatarFallback>
      </Avatar>
      <div className="max-w-3xl min-w-0 flex-1 space-y-3 py-1">
        {streamingAssistantMessage.text && (
          <MessageContent
            content={streamingAssistantMessage.text}
            hidePolityLinkPreviews={hidePolityLinkPreviews}
            renderMarkdown
          />
        )}

        {activityLabel &&
          (streamingAssistantMessage.toolPreview ? (
            <Collapsible className="group/activity text-muted-foreground text-sm">
              <CollapsibleTrigger
                ref={retainHistoryFocus}
                data-action-id="messages.assistant.activity.toggle"
                className="hover:text-foreground flex items-center gap-2 text-left transition-colors"
              >
                {activityIndicator}
                <ChevronDown className="h-3.5 w-3.5 transition-transform group-data-[state=open]/activity:rotate-180" />
              </CollapsibleTrigger>
              <CollapsibleContent className="border-border/60 bg-muted/40 mt-2 rounded-lg border px-3 py-2 font-mono text-xs break-all">
                {streamingAssistantMessage.toolPreview}
              </CollapsibleContent>
            </Collapsible>
          ) : (
            <div className="text-muted-foreground flex items-center gap-2 text-sm">
              {activityIndicator}
            </div>
          ))}

        {streamingAssistantMessage.errorMessage && (
          <div className={featureThemeClassName('messageMessageListDangerBadge')}>
            <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
            <span className="min-w-0 flex-1">{streamingAssistantMessage.errorMessage}</span>
            {streamingAssistantMessage.canRetry && streamingAssistantMessage.onRetry && (
              <Button
                data-action-id="messages.assistant.retry"
                type="button"
                variant="outline"
                size="sm"
                className="h-7 flex-shrink-0"
                onClick={() => void streamingAssistantMessage.onRetry?.()}
              >
                <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                {t('features.messages.ai.retry')}
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export interface MessageListViewProps {
  conversation: any;
  currentUserId: any;
  onAcceptConversation: any;
  onRejectConversation: any;
  resolveAttachmentCardData: any;
  t: any;
  scrollRef: any;
  hasNewMessages: any;
  otherUser: any;
  otherParticipantName: any;
  virtualRows: VirtualMessageRow[];
  spaceBefore: number;
  spaceAfter: number;
  rowsEmpty: boolean;
  scrollToBottom: any;
  handleScroll: any;
}

export function MessageListView({
  conversation,
  currentUserId,
  onAcceptConversation,
  onRejectConversation,
  resolveAttachmentCardData,
  t,
  scrollRef,
  hasNewMessages,
  otherUser,
  otherParticipantName,
  virtualRows,
  spaceBefore,
  spaceAfter,
  rowsEmpty,
  scrollToBottom,
  handleScroll,
}: MessageListViewProps) {
  const { language } = useTranslation();
  const tutorialRunId = conversation?.tutorial_run_id;
  const streamingMessage = virtualRows.find(row => row.type === 'streaming')?.streaming;
  return (
    <div className="relative min-h-0 flex-1" data-tutorial-anchor="tutorial-assistant-chat">
      {hasNewMessages && (
        <div className="pointer-events-none absolute inset-x-0 bottom-4 z-20 flex justify-center">
          <Button
            data-action-id="messages.conversation.new-messages.scroll"
            presentation="floatingShadow"
            className="pointer-events-auto"
            size="sm"
            onClick={() => {
              scrollRef.current?.focus({ preventScroll: true });
              scrollToBottom();
            }}
          >
            {translateText('generated.inline.0753_neue_nachrichten_df7c6ff1')}
          </Button>
        </div>
      )}

      <div
        ref={scrollRef}
        onScroll={handleScroll}
        role="region"
        aria-label={t('features.messages.messageHistory')}
        tabIndex={0}
        className="focus-visible:ring-ring h-full overflow-y-auto focus-visible:ring-2 focus-visible:ring-inset"
      >
        <span role="status" className="sr-only">
          {getAssistantActivityLabel(streamingMessage, t)}
        </span>
        {rowsEmpty && virtualRows.length === 0 ? (
          <div className="flex h-full items-center justify-center py-12">
            <p className="text-muted-foreground text-sm">
              {t('features.messages.conversation.noMessagesYet')}
            </p>
          </div>
        ) : (
          <div className="w-full pt-3 md:pt-0">
            <div>
              <ZeroVirtualSpacer position="before" size={spaceBefore} />
              {virtualRows
                .filter((row: any) => row.type === 'message')
                .map((row: any) => {
                  return (
                    <div
                      key={row.key}
                      {...rowAttributes(row.index, row.key)}
                      className="w-full px-4 pb-4"
                    >
                      {row.timelineBefore?.map((item: any) => (
                        <div key={item.id} className="mb-4">
                          {item.content}
                        </div>
                      ))}
                      {row.message ? (
                        <MessageBubble
                          message={resolveAppTutorialFixtureValue(row.message, {
                            tutorialRunId,
                            language,
                          })}
                          isOwnMessage={row.message.sender?.id === currentUserId}
                          isAssistantConversation={isAssistantConversation(conversation)}
                          resolveAttachmentCardData={resolveAttachmentCardData}
                        />
                      ) : (
                        <div className="flex items-start gap-3 py-2" aria-hidden="true">
                          <Skeleton className="h-8 w-8 rounded-md" />
                          <Skeleton className="h-16 max-w-xl flex-1 rounded-2xl" />
                        </div>
                      )}
                      {row.timelineAfter?.map((item: any) => (
                        <div key={item.id} className="mt-4">
                          {item.content}
                        </div>
                      ))}
                    </div>
                  );
                })}
              <ZeroVirtualSpacer position="after" size={spaceAfter} />
            </div>
            {virtualRows
              .filter((row: any) => row.type !== 'message')
              .map((row: any) => (
                <div key={row.key} className="w-full px-4 pb-4">
                  {row.type === 'streaming' && (
                    <StreamingBubble
                      streamingAssistantMessage={row.streaming}
                      otherUser={otherUser}
                      hidePolityLinkPreviews={isAssistantConversation(conversation)}
                    />
                  )}

                  {row.type === 'conversation-request' && (
                    <div className="border-t pt-4">
                      <Card surface="muted">
                        <CardContent className="flex flex-col items-center gap-3 p-4">
                          {isConversationRequester(conversation, currentUserId) ? (
                            <p className="text-center text-sm font-medium">
                              {t('features.messages.conversation.waitingForAccept', {
                                name: otherParticipantName,
                              })}
                            </p>
                          ) : (
                            <>
                              <p className="text-center text-sm font-medium">
                                {t('features.messages.conversation.wantsToStart', {
                                  name: otherParticipantName,
                                })}
                              </p>
                              <div className="flex gap-2">
                                <Button
                                  data-action-id="messages.conversation-request.accept"
                                  onClick={() => onAcceptConversation(conversation)}
                                  variant="default"
                                  size="sm"
                                >
                                  <Check className="mr-2 h-4 w-4" />
                                  {t('features.messages.conversation.accept')}
                                </Button>
                                <Button
                                  data-action-id="messages.conversation-request.reject"
                                  onClick={() => onRejectConversation(conversation)}
                                  variant="outline"
                                  size="sm"
                                >
                                  <X className="mr-2 h-4 w-4" />
                                  {t('features.messages.conversation.reject')}
                                </Button>
                              </div>
                            </>
                          )}
                        </CardContent>
                      </Card>
                    </div>
                  )}
                </div>
              ))}
          </div>
        )}
      </div>
    </div>
  );
}
