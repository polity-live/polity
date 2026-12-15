import { describe, expect, it } from 'vitest';
import type { TText, Value } from 'platejs';
import { filterDocumentToSuggestions } from '@/features/change-requests/logic/filterDocumentToSingleSuggestion';
import { collectSuggestionIds } from '@/zero/documents/shared-mutators';
import {
  cleanProtocolMarks,
  integrateProtocolMark,
  resolveProtocolMark,
  validProtocolMark,
} from '@/zero/event-protocols/change.server';
import { restoreProtocolDrafts } from '../protocol-editor-content';

const block = (id: string, ...children: TText[]) => ({ id, type: 'p', children });
const mark = (id: string, type: string, text: string) => ({
  text,
  suggestion: true,
  [`suggestion_${id}`]: { id, type, userId: 'author' },
});
const base = [block('first', { text: 'Original paragraph.' })];
const first = [
  block('first', { text: 'Original' }, mark('a', 'remove', ' paragraph'), { text: '.' }),
];
const second = [block('first', mark('b', 'insert', 'Another '), ...base[0]!.children)];

describe('native protocol suggestions', () => {
  it('merges different marks in one paragraph and filters by native ID', () => {
    const marked = integrateProtocolMark(integrateProtocolMark(base, first, 'a')!, second, 'b')!;
    expect(marked).toEqual([
      block('first', mark('b', 'insert', 'Another '), ...first[0]!.children),
    ]);
    expect(filterDocumentToSuggestions(marked, new Set(['a']))).toEqual(first);
    expect(filterDocumentToSuggestions(marked, new Set(['b']))).toHaveLength(1);
    expect(collectSuggestionIds(filterDocumentToSuggestions(marked, new Set(['b'])))).toEqual(
      new Set(['b'])
    );
    const accepted = resolveProtocolMark(marked, 'a', true);
    expect(accepted).toEqual([
      block('first', mark('b', 'insert', 'Another '), { text: 'Original' }, { text: '.' }),
    ]);
    expect(cleanProtocolMarks(accepted)).toEqual([
      block('first', { text: 'Original' }, { text: '.' }),
    ]);
  });

  it('keeps an overlapping proposal out of the document when its target was accepted', () => {
    const conflicting = [block('first', { text: 'Original ' }, mark('b', 'remove', 'paragraph.'))];
    const marked = integrateProtocolMark(
      integrateProtocolMark(base, first, 'a')!,
      conflicting,
      'b'
    )!;
    const accepted = resolveProtocolMark(marked, 'a', true);
    expect(collectSuggestionIds(accepted)).toEqual(new Set());
    expect(cleanProtocolMarks(accepted)).toEqual([
      block('first', { text: 'Original' }, { text: '.' }),
    ]);
  });

  it('recovers a legacy mark only where the original block can be located', () => {
    const preceding = block('preceding', { text: 'Another block' });
    expect(integrateProtocolMark([preceding, ...base], first, 'a')).toEqual([preceding, ...first]);
    const unrelated = block('different-doc', { text: 'New paragraph' });
    expect(integrateProtocolMark([unrelated], first, 'a')).toBeNull();
    const duplicate = block('other-id', { text: 'Original paragraph.' });
    const ambiguous = [block('unknown-id', ...first[0]!.children)];
    expect(integrateProtocolMark([...base, duplicate], ambiguous, 'a')).toBeNull();
    expect(integrateProtocolMark([duplicate, ...base], [...first, duplicate], 'a')).toEqual([
      duplicate,
      ...first,
    ]);
  });

  it('recovers a legacy inline mark in an unchanged part of a uniquely identified paragraph', () => {
    const changed = [block('first', { text: 'Corrected paragraph.' })];
    expect(integrateProtocolMark(changed, second, 'b')).toBeNull();
    const editedEnd = [block('first', { text: 'Original paragraph with added context.' })];
    expect(integrateProtocolMark(editedEnd, second, 'b')).toEqual([
      block('first', mark('b', 'insert', 'Another '), ...editedEnd[0]!.children),
    ]);
  });

  it('restores a private draft after reload and reports a stale draft without appending it', () => {
    const draft = {
      nativeId: 'b',
      markup: JSON.stringify(second),
      agendaItemId: 'topic',
      sectionRevision: 4,
      updatedAt: 1,
    };
    expect(restoreProtocolDrafts(first, [draft], 4).value).toEqual([
      block('first', mark('b', 'insert', 'Another '), ...first[0]!.children),
    ]);
    expect(restoreProtocolDrafts(base, [draft], 5)).toEqual({
      value: base,
      needsReview: new Set(['b']),
    });
  });

  it('preserves formatting and existing adjacent rich blocks', () => {
    const marked: Value = [
      block('first', { text: 'Original', bold: true }, { text: ' paragraph.' }),
      block('second', { text: 'Another paragraph.' }),
    ];
    const suggestion = [
      marked[0]!,
      block('second', { text: 'Another ' }, mark('a', 'remove', 'paragraph'), { text: '.' }),
    ];
    expect(integrateProtocolMark(marked, suggestion, 'a')).toEqual(suggestion);
    expect(validProtocolMark(suggestion, 'a', 'author')).toBe(true);
    expect(validProtocolMark(suggestion, 'a', 'different author')).toBe(false);
  });

  it('only adds a block when the proposal itself adds one', () => {
    const heading = {
      id: 'heading',
      type: 'h2',
      suggestion: { id: 'heading-insert', type: 'insert', userId: 'author' },
      children: [{ text: 'Proposed heading' }],
    };
    const marked = integrateProtocolMark(first, [heading, ...base], 'heading-insert');
    expect(marked).toEqual([heading, ...first]);
    expect(filterDocumentToSuggestions(marked ?? [], new Set(['a']))).toEqual(first);
  });
});
