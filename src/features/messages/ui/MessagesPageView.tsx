import { useLayoutEffect, useRef } from 'react';
import { useIsMobileScreen } from '@/features/shared/hooks/useIsMobileScreen';
import { FeedSplitLayout } from '@/features/shared/ui/feed';
import type { ConversationFilter } from '../hooks/useConversationFilters';
import type { Conversation, Message } from '../types/message.types';
import { ConversationList } from './ConversationList';
import { DeleteConversationDialog } from './DeleteConversationDialog';
import { GroupMembersDialog } from './GroupMembersDialog';
import { MessageView } from './MessageView';
import { NewConversationDialog } from './NewConversationDialog';
import type { SwipeNavigationHandlers } from '@/features/shared/hooks/useSwipeNavigation';
export interface MessagesPageViewProps {
  isLoading: boolean;
  allConversationsLoaded?: boolean;
  currentUserId?: string;
  filteredConversations: Conversation[];
  conversationOnlineStatus: Readonly<Record<string, boolean>>;
  selectedConversationId: string | null;
  onSelectConversation: (id: string | null) => void;
  selectedConversation?: Conversation;
  selectedMessages: Message[];
  isThreadLoading?: boolean;
  hasMoreOlderMessages: boolean;
  onLoadOlderMessages: () => void;
  onAtEndChange: (isAtEnd: boolean) => void;
  selectedConversationUserOnline: boolean;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  conversationFilter: ConversationFilter;
  onConversationFilterChange: (filter: ConversationFilter) => void;
  conversationSwipeHandlers: SwipeNavigationHandlers;
  existingConversationUserIds: string[];
  userSearchDialogOpen: boolean;
  onUserSearchDialogOpenChange: (open: boolean) => void;
  newConversationSearch: string;
  newConversationTargetUserId?: string;
  memberListDialogOpen: boolean;
  onMemberListDialogOpenChange: (open: boolean) => void;
  deleteDialogOpen: boolean;
  onDeleteDialogOpenChange: (open: boolean) => void;
  isCancelRequest: boolean;
  onTogglePin: (id: string, currentPinned: boolean) => void;
  onCreateConversationRequest: (otherUserId: string) => Promise<void>;
  onDeleteConversation: () => Promise<void>;
  onAcceptConversation: (conversation: Conversation) => Promise<void>;
  onRejectConversation: (conversation: Conversation) => void;
  onSendMessage: (content: string, contextJson: string) => Promise<boolean>;
  onNewConversationClick: () => void;
  onNewAiConversationClick: () => Promise<void>;
  onDeleteConversationClick: (id: string) => void;
  onRenameConversation: (id: string, name: string | null) => Promise<boolean>;
}

export function MessagesPageView({
  isLoading,
  allConversationsLoaded,
  currentUserId,
  filteredConversations,
  conversationOnlineStatus,
  selectedConversationId,
  onSelectConversation,
  selectedConversation,
  selectedMessages,
  isThreadLoading = false,
  hasMoreOlderMessages,
  onLoadOlderMessages,
  onAtEndChange,
  selectedConversationUserOnline,
  searchQuery,
  onSearchChange,
  conversationFilter,
  onConversationFilterChange,
  conversationSwipeHandlers,
  existingConversationUserIds,
  userSearchDialogOpen,
  onUserSearchDialogOpenChange,
  newConversationSearch,
  newConversationTargetUserId,
  memberListDialogOpen,
  onMemberListDialogOpenChange,
  deleteDialogOpen,
  onDeleteDialogOpenChange,
  isCancelRequest,
  onTogglePin,
  onCreateConversationRequest,
  onDeleteConversation,
  onAcceptConversation,
  onRejectConversation,
  onSendMessage,
  onNewConversationClick,
  onNewAiConversationClick,
  onDeleteConversationClick,
  onRenameConversation,
}: MessagesPageViewProps) {
  const isMobileScreen = useIsMobileScreen();
  const layoutRef = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<{ panel: 'thread' | 'list'; conversationId: string } | null>(null);
  const openConversationId = selectedConversation?.id;

  function selectConversation(id: string) {
    if (isMobileScreen) pendingFocus.current = { panel: 'thread', conversationId: id };
    onSelectConversation(id);
  }

  function returnToConversations() {
    if (isMobileScreen && openConversationId) {
      pendingFocus.current = { panel: 'list', conversationId: openConversationId };
    }
    onSelectConversation(null);
  }

  useLayoutEffect(() => {
    if (!isMobileScreen) {
      pendingFocus.current = null;
      return;
    }

    const request = pendingFocus.current;
    const layout = layoutRef.current;
    if (!request || !layout) return;

    if (request.panel === 'thread' && openConversationId === request.conversationId) {
      pendingFocus.current = null;
      const getBackButton = () =>
        layout.querySelector<HTMLButtonElement>('[data-action-id="messages.conversation.back"]');
      const backButton = getBackButton();
      if (backButton) {
        backButton.focus({ preventScroll: true });
        return;
      }

      // Project conversations can mount their header after the thread is selected.
      const observer = new MutationObserver(() => {
        const button = getBackButton();
        if (!button) return;
        observer.disconnect();
        const { activeElement, body } = layout.ownerDocument;
        if (activeElement === body) button.focus({ preventScroll: true });
      });
      observer.observe(layout, { childList: true, subtree: true });
      return () => observer.disconnect();
    } else if (request.panel === 'list' && !openConversationId) {
      const row = layout.querySelector<HTMLButtonElement>(
        `[data-conversation-id="${CSS.escape(request.conversationId)}"]`
      );
      (row ?? layout.querySelector<HTMLElement>('[data-slot="conversation-results"]'))?.focus();
      pendingFocus.current = null;
    }
  }, [isMobileScreen, openConversationId]);

  const messagesLayoutStyle = {
    height:
      'calc(100dvh - var(--app-shell-mobile-top-offset, 0rem) - var(--app-shell-mobile-bottom-offset, 0rem) - var(--app-shell-page-frame-y, 3rem))',
  };

  return (
    <>
      <FeedSplitLayout
        data-ui-messages=""
        ref={layoutRef}
        className="relative"
        style={messagesLayoutStyle}
      >
        <ConversationList
          className="h-full"
          isLoading={isLoading}
          allConversationsLoaded={allConversationsLoaded}
          conversations={filteredConversations}
          conversationOnlineStatus={conversationOnlineStatus}
          selectedConversationId={selectedConversationId}
          isThreadOpen={Boolean(selectedConversation)}
          onSelectConversation={selectConversation}
          searchQuery={searchQuery}
          onSearchChange={onSearchChange}
          conversationFilter={conversationFilter}
          onConversationFilterChange={onConversationFilterChange}
          currentUserId={currentUserId}
          onNewConversationClick={onNewConversationClick}
          onNewAiConversationClick={onNewAiConversationClick}
          onDeleteConversationClick={onDeleteConversationClick}
        />

        <MessageView
          className="h-full"
          conversation={selectedConversation}
          messages={selectedMessages}
          isThreadLoading={isThreadLoading}
          hasMoreOlderMessages={hasMoreOlderMessages}
          onLoadOlderMessages={onLoadOlderMessages}
          onAtEndChange={onAtEndChange}
          currentUserId={currentUserId}
          isConversationUserOnline={selectedConversationUserOnline}
          onBack={returnToConversations}
          onTogglePin={onTogglePin}
          onDeleteClick={onDeleteConversationClick}
          onMembersClick={() => onMemberListDialogOpenChange(true)}
          onRenameConversation={onRenameConversation}
          onSendMessage={onSendMessage}
          onAcceptConversation={onAcceptConversation}
          onRejectConversation={onRejectConversation}
          swipeHandlers={conversationSwipeHandlers}
        />
      </FeedSplitLayout>

      {userSearchDialogOpen ? (
        <NewConversationDialog
          open
          onOpenChange={onUserSearchDialogOpenChange}
          currentUserId={currentUserId}
          initialSearchQuery={newConversationSearch}
          initialUserId={newConversationTargetUserId}
          onUserSelect={onCreateConversationRequest}
          existingConversationUserIds={existingConversationUserIds}
        />
      ) : null}

      {memberListDialogOpen ? (
        <GroupMembersDialog
          open
          onOpenChange={onMemberListDialogOpenChange}
          conversation={selectedConversation}
        />
      ) : null}

      {deleteDialogOpen ? (
        <DeleteConversationDialog
          open
          onOpenChange={onDeleteDialogOpenChange}
          onConfirm={onDeleteConversation}
          isCancelRequest={isCancelRequest}
        />
      ) : null}
    </>
  );
}
