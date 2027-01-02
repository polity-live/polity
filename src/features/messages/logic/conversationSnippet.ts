// Only assistant output is interpreted as Markdown in MessageBubble. Keep
// user text literal. The CSS ellipsis, not a 40-character cut, fits the row.
export function conversationSnippet(content: string | null | undefined, markdown: boolean) {
  if (!content) return '';
  // Bound work for long assistant replies and keep the accessible label short.
  let preview = content.trimStart().slice(0, 512);
  if (markdown) {
    preview = preview
      .replace(/^#{1,6}\s+/, '')
      .replace(/\[([^\]\n]+)\]\([^\n)]*\)/g, '$1')
      .replace(/(\*\*|__|`)([^\n]+?)\1/g, '$2');
  }
  const characters = Array.from(preview.replace(/\s+/g, ' ').trim());
  return characters.length > 128 ? characters.slice(0, 128).join('') + '…' : characters.join('');
}
