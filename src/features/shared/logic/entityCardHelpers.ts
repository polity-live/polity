/**
 * Pure functions for entity card display in typeahead and search results.
 */

import { ENTITY_COLORS, type EntityType } from '@/features/shared/utils/entity-colors';
import { translate as translateText } from '@/features/shared/hooks/use-translation';
export { getEntityIcon } from './entityIcons';

/**
 * Returns gradient classes for an entity type card background.
 */
export function getEntityGradient(entityType: EntityType): string {
  const config = ENTITY_COLORS[entityType];
  return `bg-gradient-to-br ${config.gradient} ${config.gradientDark}`;
}

/**
 * Format a display label for an entity based on its type.
 */
export function formatEntityLabel(
  entity: {
    name?: string;
    title?: string;
    code?: string;
    first_name?: string;
    last_name?: string;
    handle?: string;
  },
  entityType: string
): string {
  switch (entityType) {
    case 'user':
      if (entity.first_name || entity.last_name) {
        return [entity.first_name, entity.last_name].filter(Boolean).join(' ');
      }
      return entity.handle || entity.name || translateText('common.unknownUser');
    case 'agenda_item':
      return (
        entity.title || entity.name || translateText('features.search.entityLabels.agenda_item')
      );
    case 'amendment':
      return (
        entity.code ||
        entity.title ||
        entity.name ||
        translateText('features.search.entityLabels.amendment')
      );
    case 'todo':
      return entity.title || entity.name || translateText('features.search.entityLabels.todo');
    default:
      return entity.name || entity.title || translateText('common.unknown');
  }
}
