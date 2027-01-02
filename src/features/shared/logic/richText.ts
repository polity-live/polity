import { toMutableJSONValue, type MutableJSONValue } from '@/zero/shared/helpers';
import type { Descendant, Value } from 'platejs';

export const EMPTY_RICH_TEXT_VALUE: Value = [
  {
    type: 'p',
    children: [{ text: '' }],
  },
];

const mediaNodeTypes = new Set(['img', 'video', 'audio', 'file', 'media_embed']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function sanitizeNode(node: unknown): Descendant {
  if (!isRecord(node)) {
    return { text: '' };
  }

  if (typeof node.text === 'string') {
    return node as Descendant;
  }

  const children = Array.isArray(node.children) ? node.children.map(sanitizeNode) : [{ text: '' }];

  return {
    ...node,
    children: children.length > 0 ? children : [{ text: '' }],
  } as Descendant;
}

function sanitizeElement(node: unknown): Value[number] {
  const sanitizedNode = sanitizeNode(node);

  if (isRecord(sanitizedNode) && Array.isArray(sanitizedNode.children)) {
    return sanitizedNode as Value[number];
  }

  return {
    type: 'p',
    children: [sanitizedNode],
  };
}

function parseStructuredRichText(value: unknown): Value | null {
  // Older profile and description fields wrap plain text alongside location metadata.
  if (isRecord(value) && typeof value.plain === 'string') {
    return plainTextToRichText(value.plain);
  }

  if (Array.isArray(value)) {
    return value.map(sanitizeElement);
  }

  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value) as unknown;
      if (
        Array.isArray(parsed) &&
        parsed.every(node => isRecord(node) && typeof node.type === 'string')
      ) {
        return parsed.map(sanitizeElement);
      }
    } catch {
      return null;
    }
  }

  return null;
}

function plainTextToRichText(text: string): Value {
  const normalized = text.replace(/\r\n/g, '\n').trim();

  if (!normalized) {
    return EMPTY_RICH_TEXT_VALUE;
  }

  const blocks = normalized
    .split(/\n{2,}/)
    .map(block => block.trim())
    .filter(Boolean);

  return blocks.map(block => ({
    type: 'p',
    children: [{ text: block }],
  }));
}

function extractText(value: Descendant | Value): string {
  if (Array.isArray(value)) {
    return value.map(extractText).join('\n');
  }

  if (typeof value.text === 'string') {
    return value.text;
  }

  return (value.children as Descendant[]).map(extractText).join('');
}

export function toRichTextValue(value: unknown): Value {
  const structuredValue = parseStructuredRichText(value);

  if (structuredValue) {
    return structuredValue.length > 0 ? structuredValue : EMPTY_RICH_TEXT_VALUE;
  }

  if (typeof value === 'string') {
    return plainTextToRichText(value);
  }

  return EMPTY_RICH_TEXT_VALUE;
}

export function richTextToPlainText(value: unknown): string {
  const structuredValue = parseStructuredRichText(value);

  if (structuredValue) {
    return extractText(structuredValue)
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  if (typeof value === 'string') {
    return value.trim();
  }

  return '';
}

export function hasRichTextContent(value: unknown): boolean {
  const structuredValue = parseStructuredRichText(value);
  if (!structuredValue) return typeof value === 'string' && value.trim().length > 0;

  return structuredValue.some(hasRenderableContent);
}

function hasRenderableContent(node: Descendant): boolean {
  if (typeof node.text === 'string') return node.text.trim().length > 0;

  return (
    (typeof node.type === 'string' &&
      mediaNodeTypes.has(node.type) &&
      typeof node.url === 'string' &&
      node.url.trim().length > 0) ||
    (Array.isArray(node.children) && node.children.some(hasRenderableContent))
  );
}

export function richTextToFormValue(value: unknown): string {
  if (typeof value === 'string') return value;
  return Array.isArray(value) ? JSON.stringify(value) : '';
}

export function toZeroRichTextValue(value: Value): MutableJSONValue {
  return toMutableJSONValue(value);
}
