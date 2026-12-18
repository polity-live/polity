import { richTextToPlainText } from '@/features/shared/logic/richText';
import { translateWithLanguage } from '@/features/shared/hooks/use-translation';
import type { Language } from '@/features/shared/global-state/language.store';
import { DEFAULT_ROLE_DESCRIPTION_KEYS } from '@/zero/rbac/default-role-copy';

export type RoleCopyScope = keyof typeof DEFAULT_ROLE_DESCRIPTION_KEYS;

export function localizeRoleCopy(
  scope: RoleCopyScope,
  role: { name?: string | null; title?: string | null; description?: unknown },
  language: Language = 'en'
) {
  const name = role.name || role.title;
  const description = richTextToPlainText(role.description) || null;
  const keys: Readonly<Record<string, string>> = DEFAULT_ROLE_DESCRIPTION_KEYS[scope];
  const key = name && Object.hasOwn(keys, name) ? keys[name] : null;

  if (
    !key ||
    !description ||
    (description !== translateWithLanguage('en', key) &&
      description !== translateWithLanguage('de', key))
  ) {
    return { name, description };
  }

  return {
    name: translateWithLanguage(language, `features.roles.standardNames.${name}`),
    description: translateWithLanguage(language, key),
  };
}
