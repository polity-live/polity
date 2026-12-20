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
import {
  applyLocalSuggestion,
  bodyValue,
  findDiscussionAnchor,
  projectProtocolSection,
  restoreProtocolDrafts,
  sectionsInValue,
  withoutComments,
} from '../protocol-editor-content';
import { agendaHeadingKey } from '../ProtocolAgendaHeading';
import type { ProtocolWorkspace } from '../ProtocolWorkflow';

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
    expect(restoreProtocolDrafts(base, [{ ...draft, markup: null }], 4)).toEqual({
      value: base,
      needsReview: new Set(),
    });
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

describe('minutes section projection', () => {
  const heading = (agendaItemId: string) => ({
    type: agendaHeadingKey,
    agendaItemId,
    children: [{ text: '' }],
  });

  it('keeps stable block IDs and rejects edits that change agenda section boundaries', () => {
    const budget = bodyValue([{ type: 'p', children: [{ text: 'Budget' }] }], 'budget');
    expect(budget).toEqual([block('budget-block-0', { text: 'Budget' })]);
    const housing = bodyValue([block('saved', { text: 'Housing' })], 'housing');
    expect(housing[0]?.id).toBe('saved');

    const document = [heading('budget'), ...budget, heading('housing'), ...housing];
    expect(sectionsInValue(document)).toEqual(
      new Map([
        ['budget', budget],
        ['housing', housing],
      ])
    );
    expect(sectionsInValue(budget, 'budget')).toEqual(new Map([['budget', budget]]));
    expect(sectionsInValue(document, 'budget')).toBeNull();
    expect(sectionsInValue([...budget, ...document])).toBeNull();
    expect(sectionsInValue([...document, heading('housing')])).toBeNull();
  });

  const comment: ProtocolWorkspace['entries'][number] = {
    id: 'comment-row',
    agenda_item_id: 'budget',
    authorId: 'owner',
    author_name: 'Owner',
    kind: 'comment',
    content: 'Review the amount',
    base_section_revision: 2,
    state: 'pending',
    createdAt: 1,
    thread: {
      nativeId: 'review',
      title: 'Review the amount',
      resolved: false,
      anchors: [{ blockId: 'proposal', start: 0, text: 'budget cap' }],
      replies: [],
    },
    change: null,
    markup: null,
    canApply: false,
    isAuthor: true,
  };

  it('reattaches a moved, unique comment across styled text and leaves resolved comments out', () => {
    const value = [
      block('proposal', { text: 'New ' }, { text: 'budget', bold: true }, { text: ' cap.' }),
    ];
    const projected = projectProtocolSection(value, [comment], null);
    expect(projected).toEqual([
      block(
        'proposal',
        { text: 'New ' },
        { text: 'budget', bold: true, comment: true, comment_review: true },
        { text: ' cap', comment: true, comment_review: true },
        { text: '.' }
      ),
    ]);
    expect(findDiscussionAnchor(new Map([['budget', projected]]), 'review')).toEqual({
      agendaItemId: 'budget',
      anchors: [{ blockId: 'proposal', start: 4, text: 'budget cap' }],
    });
    expect(findDiscussionAnchor(new Map([['budget', value]]), 'review')).toBeUndefined();
    expect(
      projectProtocolSection(
        value,
        [{ ...comment, thread: { ...comment.thread, resolved: true } }],
        null
      )
    ).toEqual(value);
  });

  it('marks the exact offset inside a nested inline link and removes only the discussion styling', () => {
    const link = { type: 'a', url: '/budget', children: [{ text: 'New budget cap update' }] };
    const value: Value = [{ id: 'proposal', type: 'p', children: [link] }];
    const anchored = {
      ...comment,
      thread: {
        ...comment.thread,
        anchors: [{ blockId: 'proposal', start: 4, text: 'budget cap' }],
      },
    };
    const projected = projectProtocolSection(value, [anchored], null);
    expect(projected[0]?.children).toEqual([
      {
        ...link,
        children: [
          { text: 'New ' },
          { text: 'budget cap', comment: true, comment_review: true },
          { text: ' update' },
        ],
      },
    ]);
    expect(withoutComments(projected)).toEqual(value);
  });

  it('keeps an ambiguous or deleted comment reachable without changing the minutes text', () => {
    const value = [block('proposal', { text: 'A budget cap differs from the budget cap.' })];
    const projected = projectProtocolSection(value, [comment], null);
    expect(findDiscussionAnchor(new Map([['budget', projected]]), 'review')).toEqual({
      agendaItemId: 'budget',
      anchors: [{ blockId: 'proposal', start: 0, text: 'A' }],
    });
    expect(projectProtocolSection([], [comment], null)).toEqual([
      block('budget-block-0', { text: '', comment: true, comment_review: true }),
    ]);
  });

  it('confirms one suggestion without another proposal or its discussion marks', () => {
    const value = [
      block(
        'minutes',
        { ...mark('approved', 'insert', 'Approved '), comment: true, comment_review: true },
        mark('draft', 'insert', 'Private '),
        { text: 'minutes.' }
      ),
    ];
    expect(projectProtocolSection(value, [], new Set(['approved']))).toEqual([
      block(
        'minutes',
        { ...mark('approved', 'insert', 'Approved '), comment: true, comment_review: true },
        { text: 'minutes.' }
      ),
    ]);
    const applied = applyLocalSuggestion(value, 'approved');
    expect(applied.markup).toEqual([
      block('minutes', mark('approved', 'insert', 'Approved '), { text: 'minutes.' }),
    ]);
    expect(applied.text).toEqual([block('minutes', { text: 'Approved ' }, { text: 'minutes.' })]);
  });
});
