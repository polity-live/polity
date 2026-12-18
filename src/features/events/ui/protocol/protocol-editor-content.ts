import type { Descendant, TElement, Value } from 'platejs';
import { NodeApi, TextApi } from 'platejs';
import { applySuggestionToContent } from '@/features/change-requests/logic/applySuggestionToContent';
import { filterDocumentToSuggestions } from '@/features/change-requests/logic/filterDocumentToSingleSuggestion';
import { toRichTextValue } from '@/features/shared/logic/richText';
import type { ProtocolAnchor, ProtocolSuggestionDraft } from '@/zero/event-protocols/schema';
import { mergeDocumentSuggestion } from '@/features/change-requests/logic/mergeDocumentSuggestion';
import { agendaHeadingKey } from './ProtocolAgendaHeading';
import type { ProtocolWorkspace } from './ProtocolWorkflow';

export const paragraph = (id: string): TElement => ({ id, type: 'p', children: [{ text: '' }] });
type Entry = ProtocolWorkspace['entries'][number];

export function bodyValue(value: unknown, agendaItemId: string): Value {
  return toRichTextValue(value).map((block, index) => ({
    ...block,
    id: block.id ?? `${agendaItemId}-block-${index}`,
  }));
}

export function sectionsInValue(value: Value, agendaItemId?: string) {
  if (agendaItemId) {
    return value.some(block => block.type === agendaHeadingKey)
      ? null
      : new Map([[agendaItemId, value]]);
  }
  const sections = new Map<string, Value>();
  let section: Value | undefined;
  for (const block of value) {
    if (block.type === agendaHeadingKey) {
      const id = String(block.agendaItemId);
      if (sections.has(id)) return null;
      section = [];
      sections.set(id, section);
    } else if (section) section.push(block);
    else return null;
  }
  return sections;
}

// Discussion marks are projected separately from the approved minutes text.
export function withoutComments(value: Value): Value {
  function clean(nodes: Descendant[]): Descendant[] {
    const result: Descendant[] = [];
    for (const node of nodes) {
      if (!TextApi.isText(node)) {
        result.push({ ...node, children: clean(node.children) });
        continue;
      }
      const { text, ...marks } = node;
      const style = Object.fromEntries(
        Object.entries(marks).filter(([key]) => key !== 'comment' && !key.startsWith('comment_'))
      );
      const previous = result.at(-1);
      if (
        TextApi.isText(previous) &&
        JSON.stringify({ ...previous, text: '' }) === JSON.stringify({ ...style, text: '' })
      ) {
        previous.text += text;
      } else result.push({ ...style, text });
    }
    return result;
  }
  return clean(value) as Value;
}

export function findDiscussionAnchor(sections: Map<string, Value>, discussionId: string) {
  const mark = `comment_${discussionId}`;
  for (const [agendaItemId, blocks] of sections) {
    const anchors: ProtocolAnchor[] = [];
    for (const block of blocks) {
      let start = 0;
      for (const [leaf] of NodeApi.texts(block)) {
        if (leaf[mark] === true) {
          const previous = anchors.at(-1);
          if (
            previous &&
            previous.blockId === block.id &&
            previous.start + previous.text.length === start
          ) {
            previous.text += leaf.text;
          } else anchors.push({ blockId: String(block.id), start, text: leaf.text });
        }
        start += leaf.text.length;
      }
    }
    if (anchors.length) return { agendaItemId, anchors };
  }
}

function showDiscussion(blocks: Value, entry: Entry) {
  if (entry.thread.resolved) return blocks;
  const mark = { comment: true, [`comment_${entry.thread.nativeId}`]: true };
  function highlight(block: TElement, start: number, end: number) {
    let offset = 0;
    function walk(nodes: Descendant[]): Descendant[] {
      return nodes.flatMap<Descendant>(node => {
        if (!TextApi.isText(node)) return [{ ...node, children: walk(node.children) }];
        const from = Math.max(0, start - offset);
        const to = Math.min(node.text.length, end - offset);
        offset += node.text.length;
        if (from >= to && (node.text || start !== end)) return [node];
        const before = node.text.slice(0, from);
        const after = node.text.slice(to);
        return [
          ...(before ? [{ ...node, text: before }] : []),
          { ...node, ...mark, text: node.text.slice(from, to) },
          ...(after ? [{ ...node, text: after }] : []),
        ];
      });
    }
    return { ...block, children: walk(block.children) };
  }
  let anchored = false;
  const annotated = blocks.map(block => {
    const text = NodeApi.string(block);
    return entry.thread.anchors
      .filter(anchor => anchor.blockId === block.id)
      .reduce((next, anchor) => {
        const first = text.indexOf(anchor.text);
        const start =
          text.slice(anchor.start, anchor.start + anchor.text.length) === anchor.text
            ? anchor.start
            : first >= 0 && first === text.lastIndexOf(anchor.text)
              ? first
              : -1;
        if (start < 0) return next;
        anchored = true;
        return highlight(next, start, start + anchor.text.length);
      }, block);
  });
  if (anchored) return annotated;
  // Legacy or deleted anchors remain reachable beside the first paragraph of their TOP.
  const first = annotated[0] ?? paragraph(`${entry.agenda_item_id}-block-0`);
  return [highlight(first, 0, Math.min(1, NodeApi.string(first).length)), ...annotated.slice(1)];
}

export function restoreProtocolDrafts(
  marked: Value,
  privateDrafts: ProtocolSuggestionDraft[],
  sectionRevision: number
) {
  let value = marked;
  const needsReview = new Set<string>();
  for (const draft of privateDrafts) {
    if (!draft.markup) continue;
    const merged =
      draft.sectionRevision === sectionRevision
        ? mergeDocumentSuggestion(value, toRichTextValue(draft.markup), draft.nativeId)
        : null;
    if (merged) value = merged;
    else needsReview.add(draft.nativeId);
  }
  return { value, needsReview };
}

export function applyLocalSuggestion(value: Value, suggestionId: string) {
  const markup = withoutComments(filterDocumentToSuggestions(value, new Set([suggestionId])));
  return { markup, text: applySuggestionToContent(markup, suggestionId, 'accept') };
}

export function projectProtocolSection(value: Value, entries: Entry[], chosen: Set<string> | null) {
  const marked = chosen ? filterDocumentToSuggestions(value, chosen) : value;
  return entries.filter(entry => entry.kind === 'comment').reduce(showDiscussion, marked);
}
