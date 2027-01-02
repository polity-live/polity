import '@/styles.css';
import { render } from '@testing-library/react';
import { createRef } from 'react';
import { it, expect, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { ConversationListView } from '../ConversationListView';

it('keeps German filters in view and moves focus without opening a thread', async () => {
  await page.viewport(320, 640);
  const onSelect = vi.fn(),
    onDelete = vi.fn(),
    onSearch = vi.fn();
  const conversations = ['Ada', 'Alina'].map(id => ({
    id,
    type: 'direct',
    messages: [],
    participants: [{ user_id: id, user: { id, first_name: id } }],
  }));
  const filterLabels: Record<string, string> = {
    all: 'Alle',
    direct: 'Direkt',
    group: 'Gruppen',
    event: 'Events',
    ai: 'KI',
  };
  const view = render(
    <div data-ui-messages style={{ width: 296, height: 550 }}>
      <ConversationListView
        className=""
        conversationFilter="all"
        conversationOnlineStatus={{}}
        conversations={conversations}
        currentUserId="owner"
        filterButtons={Object.keys(filterLabels)}
        isMobileScreen
        onConversationFilterChange={vi.fn()}
        onDeleteConversationClick={onDelete}
        onNewAiConversationClick={vi.fn()}
        onNewConversationClick={vi.fn()}
        onSearchChange={onSearch}
        onSelectConversation={onSelect}
        virtualItems={conversations.map((row, index) => ({ key: row.id, index, row }))}
        spaceBefore={0}
        spaceAfter={0}
        rowsEmpty={false}
        scrollRef={createRef<HTMLDivElement>()}
        searchQuery="a"
        selectedConversationId={null}
        t={(key: string) => filterLabels[key.split('.').at(-1)!] ?? key}
      />
    </div>
  );
  try {
    const filters = view.container.querySelector('[data-slot=conversation-filters]')!;
    expect(filters.scrollWidth).toBe(filters.clientWidth);
    const input = view.getByRole('textbox');
    input.focus();
    await userEvent.keyboard('{Shift>}{ArrowDown}{/Shift}');
    expect(document.activeElement).toBe(input);
    await userEvent.keyboard('{Escape}');
    expect(onSearch).toHaveBeenCalledWith('');
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    expect(document.activeElement).toBe(view.getByRole('button', { name: 'Alina' }));
    await userEvent.keyboard('{ArrowUp}');
    expect(document.activeElement).toBe(view.getByRole('button', { name: 'Ada' }));
    await userEvent.keyboard('{Tab}');
    expect(document.activeElement?.getAttribute('data-action-id')).toBe(
      'messages.conversation.delete.open'
    );
    await expect.poll(() => getComputedStyle(document.activeElement!).opacity).toBe('1');
    expect(onSelect).not.toHaveBeenCalled();
    expect(onDelete).not.toHaveBeenCalled();
  } finally {
    view.unmount();
  }
});
