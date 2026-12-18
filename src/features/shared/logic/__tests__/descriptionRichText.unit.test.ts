import { describe, expect, it } from 'vitest';
import { richTextToFormValue, richTextToPlainText, toRichTextValue } from '../richText';
import { richTextDescriptionSchema } from '@/zero/shared/richTextDescription';
import type { MutableJSONValue } from '@/zero/shared/helpers';
import {
  buildDelegateElectionDescription,
  getDelegateElectionVisibleDescription,
  parseDelegateElectionMetadata,
  preserveDelegateElectionMetadata,
  stripDelegateElectionMetadata,
  type DelegateElectionAssignmentMeta,
} from '@/features/elections/logic/electionAssignmentMetadata';

const formatted: MutableJSONValue[] = [
  {
    type: 'p',
    children: [
      { text: 'Wichtig: ', bold: true },
      { type: 'a', url: 'https://example.com', children: [{ text: 'Anhang', italic: true }] },
    ],
  },
  { type: 'p', listStyleType: 'decimal', indent: 1, children: [{ text: 'Schritt' }] },
];

describe('description rich text', () => {
  it('round-trips formatting through form state and the mutation schema', () => {
    const stored = richTextDescriptionSchema.parse(richTextToFormValue(formatted));

    expect(stored).toEqual(formatted);
    expect(toRichTextValue(stored)).toEqual(formatted);
    expect(richTextToPlainText(stored)).toBe('Wichtig: Anhang\nSchritt');
  });

  it('retains legacy text, normalizes Windows newlines and keeps null distinct', () => {
    expect(richTextDescriptionSchema.nullable().parse(null)).toBeNull();
    expect(richTextToPlainText(richTextDescriptionSchema.parse('Absatz 1\r\n\r\nAbsatz 2'))).toBe(
      'Absatz 1\n\nAbsatz 2'
    );
    expect(richTextDescriptionSchema.safeParse([{ type: 'p', children: [true] }]).success).toBe(
      false
    );
  });

  it('preserves delegate assignment metadata while a description changes', () => {
    const meta: DelegateElectionAssignmentMeta = {
      kind: 'delegate_election',
      targetEventId: 'target-event',
      targetGroupId: 'target-group',
      sourceGroupId: 'source-group',
      seatRoleIds: ['seat'],
      allSeatRoleIds: ['seat'],
      mode: 'single',
    };
    const old = richTextDescriptionSchema.parse(buildDelegateElectionDescription({ meta }));
    const edited = preserveDelegateElectionMetadata(old, formatted);

    expect(parseDelegateElectionMetadata(edited)).toEqual(meta);
    expect(stripDelegateElectionMetadata(edited)).toBe('Wichtig: Anhang\nSchritt');
    expect(getDelegateElectionVisibleDescription(edited)).toEqual(formatted);
  });
});
