/* @vitest-environment jsdom */

import type { ComponentProps } from 'react';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { renderComponentFlow } from '@/test/render-component-flow';
import {
  AssistantChatStreamDecoder,
  buildToolCallPreview,
} from '@/features/messages/logic/assistantStream';
import { StreamingBubble } from '@/features/messages/ui/MessageListView';

const assistant = { id: 'assistant', first_name: 'Aria', avatar: null } as NonNullable<
  ComponentProps<typeof StreamingBubble>['otherUser']
>;

afterEach(cleanup);

describe('assistant tools component flow', () => {
  it('discloses a parsed tool call alongside the streamed answer', () => {
    const decoder = new AssistantChatStreamDecoder();
    const events = decoder.push(
      '{"type":"text-delta","text":"Checking the help page"}\n{"type":"tool-call","toolName":"read_polity_docs","args":{"query":"help"}}\n'
    );
    const call = events.find(event => event.type === 'tool-call');
    const text = events.find(event => event.type === 'text-delta');
    renderComponentFlow(
      <StreamingBubble
        otherUser={assistant}
        hidePolityLinkPreviews
        streamingAssistantMessage={{
          text: text?.text ?? '',
          isCompressing: false,
          isThinking: false,
          isToolCalling: true,
          toolName: 'Polity Docs',
          toolPreview: call ? buildToolCallPreview(call.toolName, call.args) : null,
        }}
      />
    );

    expect(screen.getByText('Checking the help page')).toBeTruthy();
    const details = screen.getByRole('button', { name: 'Using Polity Docs…' });
    expect(details.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(details);
    expect(details.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('read_polity_docs(query: "help")')).toBeTruthy();
    fireEvent.click(details);
    expect(details.getAttribute('aria-expanded')).toBe('false');
  });

  it('keeps ongoing activity visible without a disclosure before tool details are available', () => {
    renderComponentFlow(
      <StreamingBubble
        otherUser={assistant}
        hidePolityLinkPreviews
        streamingAssistantMessage={{
          text: '',
          isCompressing: false,
          isThinking: false,
          isToolCalling: true,
        }}
      />
    );

    expect(screen.getByText(/is using a tool/)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
