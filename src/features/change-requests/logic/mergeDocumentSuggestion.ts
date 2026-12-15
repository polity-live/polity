import { TextApi, type Descendant, type Value } from 'platejs';
import { areEditorValuesEqual } from '@/features/shared/logic/editorContentSync';
import { applySuggestionToContent } from './applySuggestionToContent';
import { filterDocumentToSuggestions } from './filterDocumentToSingleSuggestion';

interface Mark {
  id: string;
  type: string;
}

function inlineMark(node: Descendant, id: string) {
  return Object.entries(node).find(
    ([key, value]) => key.startsWith('suggestion_') && (value as Mark)?.id === id
  );
}

function insertion(node: Descendant) {
  return Object.entries(node).some(
    ([key, value]) =>
      (key === 'suggestion' || key.startsWith('suggestion_')) &&
      ((value as Mark)?.type === 'insert' || (value as Mark)?.type === 'replace')
  );
}

function marks(node: Descendant) {
  return Object.entries(node).filter(
    ([key, value]) =>
      key.startsWith('suggestion_') || (key === 'suggestion' && typeof value === 'object')
  );
}

function properties(node: Descendant) {
  const { id: _id, children: _children, text: _text, ...props } = node;
  return props;
}

function comparable(nodes: Descendant[]) {
  const result: Descendant[] = [];
  for (const node of nodes) {
    const props = properties(node);
    if (!TextApi.isText(node)) {
      result.push({ ...props, children: comparable(node.children) } as Descendant);
      continue;
    }
    if (!node.text && !Object.keys(props).length && nodes.length > 1) continue;
    const previous = result.at(-1);
    if (TextApi.isText(previous) && areEditorValuesEqual(properties(previous), props)) {
      previous.text += node.text;
    } else result.push({ ...props, text: node.text });
  }
  return result.length ? result : [{ text: '' }];
}

function baseOf(node: Descendant) {
  return filterDocumentToSuggestions([node] as Value, new Set())[0] as Descendant | undefined;
}

function mergeSiblings(
  current: Descendant[],
  source: Descendant[],
  id: string
): Descendant[] | null {
  const result: Descendant[] = [];
  const left = [...current];
  const right = [...source];
  let a = 0;
  let b = 0;
  while (a < left.length || b < right.length) {
    const existing = left[a];
    const proposed = right[b];
    if (existing && insertion(existing)) {
      result.push(existing);
      a++;
      continue;
    }
    if (proposed && insertion(proposed)) {
      result.push(proposed);
      b++;
      continue;
    }
    if (TextApi.isText(existing) && !existing.text && !marks(existing).length) {
      a++;
      continue;
    }
    if (TextApi.isText(proposed) && !proposed.text && !marks(proposed).length) {
      b++;
      continue;
    }
    if (!existing || !proposed) return null;
    if (TextApi.isText(existing) && TextApi.isText(proposed)) {
      const length = Math.min(existing.text.length, proposed.text.length);
      const text = existing.text.slice(0, length);
      if (!length || text !== proposed.text.slice(0, length)) return null;
      const mark = inlineMark(proposed, id);
      result.push(
        mark ? { ...existing, text, suggestion: true, [mark[0]]: mark[1] } : { ...existing, text }
      );
      if (length === existing.text.length) a++;
      else left[a] = { ...existing, text: existing.text.slice(length) };
      if (length === proposed.text.length) b++;
      else right[b] = { ...proposed, text: proposed.text.slice(length) };
    } else if (!TextApi.isText(existing) && !TextApi.isText(proposed)) {
      const base = baseOf(existing);
      const sourceBase = baseOf(proposed);
      if (!base || !sourceBase || !areEditorValuesEqual(properties(base), properties(sourceBase)))
        return null;
      const blockMark = marks(proposed)[0];
      if (blockMark && marks(existing).length) return null;
      const children = mergeSiblings(existing.children, proposed.children, id);
      if (!children) return null;
      result.push({ ...existing, ...Object.fromEntries(marks(proposed)), children });
      a++;
      b++;
    } else return null;
  }
  return result.length ? result : [{ text: '' }];
}

function sameBase(left: Descendant[], right: Descendant[]) {
  return areEditorValuesEqual(comparable(left), comparable(right));
}

function textOfPlainParagraph(node: Descendant) {
  if (
    node.type !== 'p' ||
    !Array.isArray(node.children) ||
    !node.children.every(child => TextApi.isText(child) && !Object.keys(properties(child)).length)
  )
    return undefined;
  return node.children.map(child => child.text).join('');
}

function sharedPrefix(left: string, right: string) {
  let length = 0;
  while (length < left.length && length < right.length && left[length] === right[length]) length++;
  return length;
}

// For legacy snapshots whose paragraph was edited elsewhere, use its stable ID
// and only a mark lying entirely outside every possible alignment of the edit.
function mergeIntoEditedParagraph(current: Value, source: Descendant, id: string): Value | null {
  if (
    !source.id ||
    !Array.isArray(source.children) ||
    marks(source).length ||
    !source.children.every(child => TextApi.isText(child))
  )
    return null;
  const indexes = current.flatMap((node, index) => (node.id === source.id ? [index] : []));
  if (indexes.length !== 1) return null;
  const [index] = indexes;
  const block = current[index];
  const original = baseOf(source);
  const existing = baseOf(block);
  if (!original || !existing || !areEditorValuesEqual(properties(original), properties(existing)))
    return null;
  const before = textOfPlainParagraph(original);
  const after = textOfPlainParagraph(existing);
  if (before === undefined || after === undefined || before === after) return null;
  let offset = 0;
  const spans = source.children.map(node => {
    const start = offset;
    if (!insertion(node)) offset += (node as { text: string }).text.length;
    return { node, start, end: offset, marked: !!inlineMark(node, id) };
  });
  const first = spans.findIndex(span => span.marked);
  let last = spans.length - 1;
  while (last >= 0 && !spans[last]?.marked) last--;
  if (first < 0 || last < 0) return null;
  const from = spans[first].start;
  const to = spans[last].end;
  let commonEnd = 0;
  while (
    commonEnd < before.length &&
    commonEnd < after.length &&
    before[before.length - 1 - commonEnd] === after[after.length - 1 - commonEnd]
  )
    commonEnd++;
  const commonStart = sharedPrefix(before, after);
  const shortest = Math.min(before.length, after.length);
  const earliestEdit = Math.min(commonStart, shortest - commonEnd);
  const latestEdit = Math.max(before.length - commonEnd, commonStart + before.length - shortest);
  const shift = to < earliestEdit ? 0 : from > latestEdit ? after.length - before.length : null;
  if (shift === null) return null;
  const rebased = {
    ...source,
    children: [
      { text: after.slice(0, from + shift) },
      ...spans.slice(first, last + 1).map(span => span.node),
      { text: after.slice(to + shift) },
    ],
  };
  const merged = mergeSiblings([block], [rebased], id);
  return merged
    ? [...current.slice(0, index), ...(merged as Value), ...current.slice(index + 1)]
    : null;
}

/**
 * Overlay one native Plate suggestion without changing the existing text or other suggestions.
 * The old section must still match, or the original location must be unambiguous.
 */
export function mergeDocumentSuggestion(
  current: Value,
  markup: Value,
  id: string,
  { preserveAnchors = false } = {}
): Value | null {
  const base = filterDocumentToSuggestions(current, new Set());
  const sourceBase = applySuggestionToContent(markup, id, 'reject');
  const baseIds = new Set(base.map(node => node.id));
  const sameOrder = sourceBase.every(
    (node, index) =>
      base[index]?.id === node.id || (!preserveAnchors && (!node.id || !baseIds.has(node.id)))
  );
  if (sameOrder && sameBase(base, sourceBase))
    return mergeSiblings(current, markup, id) as Value | null;

  const affected = markup.flatMap((node, index) =>
    areEditorValuesEqual([node], applySuggestionToContent([node], id, 'reject')) ? [] : [index]
  );
  const first = affected[0];
  const last = affected.at(-1);
  if (first === undefined || last === undefined) return null;
  const span = markup.slice(first, last + 1);
  const anchor = applySuggestionToContent(span, id, 'reject');
  const roots = current
    .map((node, index) => ({ node, index, clean: baseOf(node) }))
    .filter((row): row is typeof row & { clean: Descendant } => row.clean !== undefined);
  if (!anchor.length) {
    if (!preserveAnchors) return null;
    const before = markup[first - 1]?.id;
    const after = markup[last + 1]?.id;
    if ((!before && first > 0) || (!after && last < markup.length - 1)) return null;
    const gaps = Array.from({ length: roots.length + 1 }, (_, index) => index).filter(
      index =>
        (before ? roots[index - 1]?.node.id === before : index === 0) &&
        (after ? roots[index]?.node.id === after : index === roots.length)
    );
    if (gaps.length !== 1) return null;
    const index = roots[gaps[0]]?.index ?? current.length;
    return [...current.slice(0, index), ...span, ...current.slice(index)];
  }
  const candidates = roots.flatMap((_row, index) => {
    const range = roots.slice(index, index + anchor.length);
    return sameBase(
      range.map(member => member.clean),
      anchor
    )
      ? [range]
      : [];
  });
  const matchingIds = candidates.filter(range =>
    range.every((row, index) => row.node.id && row.node.id === anchor[index]?.id)
  );
  const matches = preserveAnchors || matchingIds.length ? matchingIds : candidates;
  if (matches.length !== 1)
    return !matches.length && first === last
      ? mergeIntoEditedParagraph(current, span[0], id)
      : null;
  const [match] = matches;
  const firstRoot = match[0];
  const lastRoot = match.at(-1);
  if (!firstRoot || !lastRoot) return null;
  const start = firstRoot.index;
  const end = lastRoot.index + 1;
  const merged = mergeSiblings(current.slice(start, end), span, id);
  return merged ? [...current.slice(0, start), ...(merged as Value), ...current.slice(end)] : null;
}
