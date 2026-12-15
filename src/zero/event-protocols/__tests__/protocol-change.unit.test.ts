import { expect, it } from 'vitest';
import {
  applyProtocolTextChange,
  protocolTextChange,
  verifiedProtocolMarkup,
} from '../change.server';

const p = (id: string, text: string) => ({ id, type: 'p', children: [{ text }] });

it('preserves accepted edits in another block when applying a proposal', () => {
  const first = p('first', 'Old first paragraph');
  const second = p('second', 'Old second paragraph');
  const revised = p('second', 'New second paragraph');
  const change = protocolTextChange([first, second], [first, revised])!;
  const revisedFirst = p('first', 'New first paragraph');
  expect(applyProtocolTextChange([revisedFirst, second], change)).toEqual([revisedFirst, revised]);
  expect(
    applyProtocolTextChange([revisedFirst, p('second', 'Edited elsewhere')], change)
  ).toBeNull();
});

it('rejects an insertion when the surrounding paragraphs no longer mark one position', () => {
  const left = p('left', 'Left paragraph');
  const right = p('right', 'Right paragraph');
  const inserted = p('new', 'New paragraph');
  const change = protocolTextChange([left, right], [left, inserted, right])!;
  expect(applyProtocolTextChange([left, right], change)).toEqual([left, inserted, right]);
  expect(applyProtocolTextChange([left, inserted, right], change)).toBeNull();
});

it('preserves Plate insertion markup for a previously empty agenda section', () => {
  const text = 'First minutes for this topic';
  const markup = [
    {
      ...p('first', text),
      children: [{ text, suggestion_first: { id: 'first', type: 'insert' } }],
    },
  ];

  expect(verifiedProtocolMarkup([], [p('first', text)], markup)).toEqual(markup);
  expect(verifiedProtocolMarkup([], [p('first', 'Different text')], markup)).toBeUndefined();
});

it('verifies marks inserted in the middle of a Plate text leaf', () => {
  const markup: Parameters<typeof verifiedProtocolMarkup>[2] = [
    {
      id: 'one',
      type: 'p',
      children: [
        { text: 'Start ' },
        { text: 'with a change ', suggestion_edit: { id: 'edit', type: 'insert' } },
        { text: 'here' },
      ],
    },
  ];
  expect(
    verifiedProtocolMarkup([p('one', 'Start here')], [p('one', 'Start with a change here')], markup)
  ).toEqual(markup);
});
