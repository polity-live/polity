import type { Language } from '@/features/shared/global-state/language.store';
import { translateWithLanguage } from '@/features/shared/hooks/use-translation';
import deTranslation from '@/i18n/locales/de/deTranslation';
import enTranslation from '@/i18n/locales/en/enTranslation';
import { NOTIFICATION_COPY_KEYS } from './notification-copy-keys';

interface TemplateMatch {
  key: string;
  placeholders: string[];
  pattern: RegExp;
}

type TranslationTree = Record<string, unknown>;

const itemTemplateKeys = new Set(
  Object.values(NOTIFICATION_COPY_KEYS).flatMap(entry => [...entry.titleKeys, ...entry.messageKeys])
);

function isNotificationKey(key: string): boolean {
  if (itemTemplateKeys.has(key)) return true;
  if (key.startsWith('features.notifications.')) return true;
  if (key === 'common.creationFinalization.entities.payment') return true;
  const generatedId = /^generated\.inline\.(\d{4})_/.exec(key)?.[1];
  if (!generatedId) return false;
  const id = Number(generatedId);
  return (id >= 127 && id <= 469) || (id >= 9001 && id <= 9002);
}

function flattenStrings(
  value: unknown,
  prefix = '',
  result = new Map<string, string>()
): Map<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return result;
  for (const [name, child] of Object.entries(value as TranslationTree)) {
    const key = prefix ? `${prefix}.${name}` : name;
    if (typeof child === 'string' && isNotificationKey(key)) result.set(key, child);
    else flattenStrings(child, key, result);
  }
  return result;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function compileTemplate(key: string, template: string): TemplateMatch {
  const placeholders: string[] = [];
  let pattern = '^';
  let offset = 0;
  for (const match of template.matchAll(/\{\{(\w+)\}\}/g)) {
    pattern += escapeRegExp(template.slice(offset, match.index));
    pattern += '(.+?)';
    placeholders.push(match[1]);
    offset = match.index + match[0].length;
  }
  pattern += `${escapeRegExp(template.slice(offset))}$`;
  return { key, placeholders, pattern: new RegExp(pattern, 's') };
}

const templatesByLanguage: Record<Language, Map<string, string>> = {
  de: flattenStrings(deTranslation),
  en: flattenStrings(enTranslation),
};
const exactMatches = new Map<string, Set<string>>();
const templateMatches: TemplateMatch[] = [];
const templatesByKey = new Map<string, TemplateMatch[]>();

for (const templates of Object.values(templatesByLanguage)) {
  for (const [key, template] of templates) {
    if (template.includes('{{')) {
      const compiled = compileTemplate(key, template);
      templateMatches.push(compiled);
      const entries = templatesByKey.get(key) ?? [];
      entries.push(compiled);
      templatesByKey.set(key, entries);
    } else {
      const keys = exactMatches.get(template) ?? new Set<string>();
      keys.add(key);
      exactMatches.set(template, keys);
    }
  }
}

function matchTemplate(
  value: string,
  allowedKeys?: readonly string[]
): { key: string; params?: Record<string, string> } | null {
  const keyFilter = (key: string) => !allowedKeys || allowedKeys.includes(key);
  if (templatesByLanguage.en.has(value) && keyFilter(value)) return { key: value };
  const exactKey = Array.from(exactMatches.get(value) ?? [])
    .reverse()
    .find(keyFilter);
  if (exactKey) return { key: exactKey };

  const candidates = allowedKeys
    ? allowedKeys.flatMap(key => templatesByKey.get(key) ?? [])
    : templateMatches;
  for (const candidate of candidates) {
    const match = candidate.pattern.exec(value);
    if (!match) continue;
    return {
      key: candidate.key,
      params: Object.fromEntries(
        candidate.placeholders.map((placeholder, index) => [placeholder, match[index + 1]])
      ),
    };
  }
  return null;
}

/**
 * Re-localizes known system notification copy without touching user-authored text.
 * This keeps old notification rows compatible while push delivery follows the
 * recipient's persisted language preference.
 */
export function localizeNotificationCopy(
  value: string | undefined,
  language: Language,
  allowedKeys?: readonly string[],
  fallbackParams?: Record<string, string>
): string | undefined {
  if (!value) return value;
  const matched = matchTemplate(value, allowedKeys);
  if (!matched) return value;
  if (!fallbackParams) return translateWithLanguage(language, matched.key, matched.params);
  const resolvedParams = { ...fallbackParams };
  for (const [name, captured] of Object.entries(matched.params ?? {})) {
    if (!Object.hasOwn(resolvedParams, name) || captured !== `{{${name}}}`) {
      resolvedParams[name] = captured;
    }
  }
  return translateWithLanguage(language, matched.key, resolvedParams);
}

export function localizeNotificationItemCopy(
  notification: {
    type?: string | null;
    title?: string | null;
    message?: string | null;
  },
  language: Language,
  messageFallbackParams?: Record<string, string>
) {
  const { type, title, message } = notification;
  if (!type || !Object.hasOwn(NOTIFICATION_COPY_KEYS, type)) return { title, message };
  const keys = NOTIFICATION_COPY_KEYS[type];
  return {
    title: localizeNotificationCopy(title ?? undefined, language, keys.titleKeys),
    message: localizeNotificationCopy(
      message ?? undefined,
      language,
      keys.messageKeys,
      messageFallbackParams
    ),
  };
}
