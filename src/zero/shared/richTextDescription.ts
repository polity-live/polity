import { z } from 'zod';
import { jsonSchema, type MutableJSONValue } from './helpers';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isRichTextNode(value: unknown): boolean {
  return (
    isRecord(value) &&
    (typeof value.text === 'string' ||
      (typeof value.type === 'string' &&
        Array.isArray(value.children) &&
        value.children.every(isRichTextNode)))
  );
}

function isRichTextArray(value: unknown): value is MutableJSONValue[] {
  return (
    Array.isArray(value) &&
    value.every(block => isRecord(block) && Array.isArray(block.children) && isRichTextNode(block))
  );
}

export function plainDescriptionToRichText(value: string): MutableJSONValue[] {
  return [{ type: 'p', children: [{ text: value.replace(/\r\n?/g, '\n') }] }];
}

// Keep older clients and server-generated descriptions compatible with JSON columns.
export const richTextDescriptionSchema = jsonSchema.transform((input, ctx): MutableJSONValue => {
  if (typeof input === 'string') {
    if (input.trimStart().startsWith('[')) {
      try {
        const parsed: unknown = JSON.parse(input);
        if (isRichTextArray(parsed)) return parsed;
      } catch {
        // A description can contain any literal text.
      }
    }
    return plainDescriptionToRichText(input);
  }
  if (isRichTextArray(input)) return input;
  ctx.addIssue({ code: 'custom', message: 'Expected a Plate document' });
  return z.NEVER;
});

export function descriptionPlainText(value: MutableJSONValue): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(descriptionPlainText).join('\n');
  if (value && typeof value === 'object') {
    if (typeof value.text === 'string') return value.text;
    if (Array.isArray(value.children)) return value.children.map(descriptionPlainText).join('');
  }
  return '';
}
