import { describe, expect, it } from 'vitest';
import { conversationSnippet } from '../logic/conversationSnippet';

describe('conversation snippets', () => {
  it('only removes Markdown formatting from assistant output', () => {
    const source = '## **Antrag**\n[Am Park](https://example.test/a) mit `Frist`';
    expect(conversationSnippet(source, true)).toBe('Antrag Am Park mit Frist');
    expect(conversationSnippet(source, false)).toBe(source.replace('\n', ' '));
    expect(conversationSnippet('3 * 5 = 15', true)).toBe('3 * 5 = 15');
  });
  it('preserves empty states and bounds the label without splitting surrogate pairs', () => {
    expect(conversationSnippet(null, true)).toBe('');
    expect(conversationSnippet('   \n ', false)).toBe('');
    expect(conversationSnippet('a'.repeat(127) + '🌿etc', false)).toBe('a'.repeat(127) + '🌿…');
  });
});
