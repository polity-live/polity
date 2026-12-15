import { isDeepStrictEqual } from 'node:util';
import { applySuggestionToContent } from '@/features/change-requests/logic/applySuggestionToContent';
import { filterDocumentToSuggestions } from '@/features/change-requests/logic/filterDocumentToSingleSuggestion';
import { mergeDocumentSuggestion } from '@/features/change-requests/logic/mergeDocumentSuggestion';
import { createChangeRequestDiffSnapshot } from '@/features/change-requests/utils/suggestion-extraction';
import { assertOnlyDocumentSuggestionChanged } from '@/zero/change-requests/document-integrity';
import type { Descendant, Value } from 'platejs';
import { collectSuggestionIds } from '../documents/shared-mutators';
import type { MutableJSONValue } from '../shared/helpers';
import type { ProtocolThread } from './schema';

type Blocks = MutableJSONValue[];

// oxlint-disable-next-line typescript/consistent-type-definitions -- Stored as a JSON object in event_protocol_entry.
export type ProtocolTextChange = {
  before: Blocks;
  after: Blocks;
  left: MutableJSONValue;
  right: MutableJSONValue;
  markup?: Blocks;
  thread?: ProtocolThread;
};

function comparable(value: MutableJSONValue): MutableJSONValue {
  if (Array.isArray(value)) return value.map(comparable);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => key !== 'id')
      .map(([key, child]) => [
        key,
        key === 'children' && Array.isArray(child) ? comparableChildren(child) : comparable(child),
      ])
  );
}

function comparableChildren(children: Blocks): Blocks {
  const result: Blocks = [];
  for (const child of children.map(comparable)) {
    if (children.length > 1 && isDeepStrictEqual(child, { text: '' })) continue;
    const previous = result.at(-1);
    if (
      previous &&
      child &&
      typeof previous === 'object' &&
      typeof child === 'object' &&
      !Array.isArray(previous) &&
      !Array.isArray(child) &&
      typeof previous.text === 'string' &&
      typeof child.text === 'string' &&
      isDeepStrictEqual({ ...previous, text: '' }, { ...child, text: '' })
    ) {
      previous.text += child.text;
    } else result.push(child);
  }
  return result;
}

function comparableDocument(value: Blocks) {
  const placeholderOnly = value.every(
    block =>
      block &&
      typeof block === 'object' &&
      !Array.isArray(block) &&
      block.type === 'p' &&
      Array.isArray(block.children) &&
      block.children.every(child => isDeepStrictEqual(child, { text: '' }))
  );
  return placeholderOnly ? [] : comparable(value);
}

export function protocolPlateBody(children: Blocks, agendaItemId: string): Value {
  const body = children as Value;
  return body.length
    ? body.map((block, index) => ({ ...block, id: block.id ?? `${agendaItemId}-block-${index}` }))
    : [{ type: 'p', id: `${agendaItemId}-block-0`, children: [{ text: '' }] }];
}

export function validProtocolMark(markup: Value, id: string, authorId: string | null) {
  let found = false;
  function safeProperties(properties: unknown) {
    if (properties === undefined) return true;
    return (
      !!properties &&
      typeof properties === 'object' &&
      !Array.isArray(properties) &&
      Object.entries(properties).every(
        ([key, value]) =>
          ![
            'id',
            'children',
            'text',
            'agendaItemId',
            'structureProtected',
            '__proto__',
            'constructor',
            'prototype',
          ].includes(key) &&
          !key.startsWith('suggestion') &&
          !key.startsWith('comment') &&
          (key !== 'type' || (typeof value === 'string' && !value.startsWith('protocol-')))
      )
    );
  }
  function visit(nodes: Descendant[]): boolean {
    return nodes.every(
      node =>
        (typeof node.type !== 'string' || !node.type.startsWith('protocol-')) &&
        Object.entries(node).every(([key, value]) => {
          if (key === 'children') return Array.isArray(value) && visit(value);
          if (key.startsWith('comment')) return false;
          if (!key.startsWith('suggestion_') && (key !== 'suggestion' || value === true))
            return true;
          if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
          const mark = value as Record<string, unknown>;
          if (
            mark.id !== id ||
            (authorId && mark.userId !== authorId) ||
            (key !== 'suggestion' && key !== `suggestion_${id}`) ||
            !['insert', 'remove', 'replace', 'update'].includes(String(mark.type)) ||
            !safeProperties(mark.properties) ||
            !safeProperties(mark.newProperties)
          )
            return false;
          found = true;
          return true;
        })
    );
  }
  return visit(markup) && found;
}

export function integrateProtocolMark(
  current: Value,
  markup: Value,
  id: string,
  options?: Parameters<typeof mergeDocumentSuggestion>[3]
) {
  if (collectSuggestionIds(current).has(id)) return null;
  const merged = mergeDocumentSuggestion(current, markup, id, options);
  if (!merged || !collectSuggestionIds(merged).has(id)) return null;
  try {
    assertOnlyDocumentSuggestionChanged(current, merged, id);
  } catch {
    return null;
  }
  return merged;
}

export function resolveProtocolMark(current: Value, id: string, accepted: boolean) {
  if (!accepted) return applySuggestionToContent(current, id, 'reject');
  const applied = applySuggestionToContent(current, id, 'accept');
  const remaining = collectSuggestionIds(current);
  remaining.delete(id);
  const affected = overlappingProtocolMarks(current, id);
  for (const otherId of remaining) {
    if (
      !isDeepStrictEqual(
        createChangeRequestDiffSnapshot(otherId, current),
        createChangeRequestDiffSnapshot(otherId, applied)
      )
    )
      affected.add(otherId);
  }
  // Strip affected proposals before accepting so a rejected formatting mark
  // cannot restore its original properties over the accepted change.
  const compatible = [...affected].reduce(
    (value, otherId) => applySuggestionToContent(value, otherId, 'reject'),
    current
  );
  return applySuggestionToContent(compatible, id, 'accept');
}

function overlappingProtocolMarks(value: Value, id: string) {
  const overlapping = new Set<string>();
  const visit = (nodes: Descendant[], ancestorIds: Set<string>) => {
    for (const node of nodes) {
      const local = collectSuggestionIds([{ ...node, children: [] }]);
      if (local.has(id)) {
        collectSuggestionIds([node]).forEach(otherId => overlapping.add(otherId));
        ancestorIds.forEach(otherId => overlapping.add(otherId));
      }
      if (
        id !== (node.suggestion as { id?: string } | undefined)?.id &&
        Array.isArray(node.children)
      )
        visit(node.children, local.size ? new Set([...ancestorIds, ...local]) : ancestorIds);
    }
  };
  visit(value, new Set());
  overlapping.delete(id);
  return overlapping;
}

export function cleanProtocolMarks(value: Value) {
  const clean = filterDocumentToSuggestions(value, new Set()) as Blocks;
  return isDeepStrictEqual(comparableDocument(clean), []) ? [] : clean;
}

export function verifiedProtocolMarkup(base: Blocks, proposed: Blocks, markup: Blocks) {
  const plate = markup as Value;
  const ids = [...collectSuggestionIds(plate)];
  if (!ids.length) return undefined;
  const accepted = ids.reduce((value, id) => applySuggestionToContent(value, id, 'accept'), plate);
  const rejected = filterDocumentToSuggestions(plate, new Set());
  return isDeepStrictEqual(comparableDocument(rejected as Blocks), comparableDocument(base)) &&
    isDeepStrictEqual(comparableDocument(accepted as Blocks), comparableDocument(proposed))
    ? markup
    : undefined;
}

export function protocolTextChange(base: Blocks, proposed: Blocks): ProtocolTextChange | null {
  if (isDeepStrictEqual(comparable(base), comparable(proposed))) return null;
  let start = 0;
  while (
    start < base.length &&
    start < proposed.length &&
    isDeepStrictEqual(comparable(base[start]), comparable(proposed[start]))
  ) {
    start += 1;
  }
  let end = base.length;
  let proposedEnd = proposed.length;
  while (
    end > start &&
    proposedEnd > start &&
    isDeepStrictEqual(comparable(base[end - 1]), comparable(proposed[proposedEnd - 1]))
  ) {
    end -= 1;
    proposedEnd -= 1;
  }
  return {
    before: base.slice(start, end),
    after: proposed.slice(start, proposedEnd),
    left: base[start - 1] ?? null,
    right: base[end] ?? null,
  };
}

export function applyProtocolTextChange(
  current: Blocks,
  change: ProtocolTextChange
): Blocks | null {
  if (!Array.isArray(change?.before) || !Array.isArray(change.after)) return null;
  const matchingStarts: number[] = [];
  for (let start = 0; start <= current.length - change.before.length; start += 1) {
    const end = start + change.before.length;
    if (!isDeepStrictEqual(current.slice(start, end), change.before)) continue;
    if (
      !change.before.length &&
      (!isDeepStrictEqual(current[start - 1] ?? null, change.left) ||
        !isDeepStrictEqual(current[end] ?? null, change.right))
    )
      continue;
    matchingStarts.push(start);
  }

  const candidates =
    matchingStarts.length > 1
      ? matchingStarts.filter(
          start =>
            isDeepStrictEqual(current[start - 1] ?? null, change.left) &&
            isDeepStrictEqual(current[start + change.before.length] ?? null, change.right)
        )
      : matchingStarts;
  if (candidates.length !== 1) return null;
  const [start] = candidates;
  return [
    ...current.slice(0, start),
    ...change.after,
    ...current.slice(start + change.before.length),
  ];
}
