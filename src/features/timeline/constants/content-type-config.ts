import { getContentTypeToneClasses, getEntityGradientClasses } from '@/features/shared/theme';
import { type LucideIcon } from 'lucide-react';
import { getEntityIcon } from '@/features/shared/logic/entityIcons';

/**
 * Content type configuration for the Pinterest-style timeline
 * Each content type has an icon, label key, default gradient, and accent color
 */

export type ContentType =
  | 'group'
  | 'event'
  | 'meetup'
  | 'amendment'
  | 'agenda_item'
  | 'vote'
  | 'election'
  | 'video'
  | 'image'
  | 'statement'
  | 'todo'
  | 'blog'
  | 'payment'
  | 'action'
  | 'workflow'
  | 'user'
  | 'studio';

export interface ContentTypeConfig {
  icon: LucideIcon;
  labelKey: string;
  gradient: string;
  gradientDark: string;
  accentColor: string;
  borderColor: string;
}

function createContentTypeConfig(type: ContentType, labelKey: string): ContentTypeConfig {
  const tone = getContentTypeToneClasses(type);

  return {
    icon: getEntityIcon(type),
    labelKey,
    gradient: getEntityGradientClasses(type),
    gradientDark: '',
    accentColor: tone.text,
    borderColor: tone.border,
  };
}

export const CONTENT_TYPE_CONFIG: Record<ContentType, ContentTypeConfig> = {
  group: createContentTypeConfig('group', 'features.timeline.contentTypes.group'),
  event: createContentTypeConfig('event', 'features.timeline.contentTypes.event'),
  meetup: createContentTypeConfig('meetup', 'features.timeline.contentTypes.meetup'),
  amendment: createContentTypeConfig('amendment', 'features.timeline.contentTypes.amendment'),
  agenda_item: createContentTypeConfig('agenda_item', 'features.timeline.contentTypes.agendaItem'),
  vote: createContentTypeConfig('vote', 'features.timeline.contentTypes.vote'),
  election: createContentTypeConfig('election', 'features.timeline.contentTypes.election'),
  video: createContentTypeConfig('video', 'features.timeline.contentTypes.video'),
  image: createContentTypeConfig('image', 'features.timeline.contentTypes.image'),
  statement: createContentTypeConfig('statement', 'features.timeline.contentTypes.statement'),
  todo: createContentTypeConfig('todo', 'features.timeline.contentTypes.todo'),
  blog: createContentTypeConfig('blog', 'features.timeline.contentTypes.blog'),
  payment: createContentTypeConfig('payment', 'features.timeline.contentTypes.payment'),
  action: createContentTypeConfig('action', 'features.timeline.contentTypes.action'),
  workflow: createContentTypeConfig('workflow', 'features.timeline.contentTypes.workflow'),
  user: createContentTypeConfig('user', 'features.timeline.contentTypes.user'),
  studio: createContentTypeConfig('studio', 'features.timeline.contentTypes.studio'),
};

/**
 * Get the full gradient class for a content type
 */
export function getContentTypeGradient(type: ContentType): string {
  return getEntityGradientClasses(type);
}

/**
 * Content type labels for i18n
 */
export const CONTENT_TYPE_LABELS: Record<ContentType, string> = {
  group: 'features.timeline.contentTypes.group',
  event: 'features.timeline.contentTypes.event',
  meetup: 'features.timeline.contentTypes.meetup',
  amendment: 'features.timeline.contentTypes.amendment',
  agenda_item: 'features.timeline.contentTypes.agendaItem',
  vote: 'features.timeline.contentTypes.vote',
  election: 'features.timeline.contentTypes.election',
  video: 'features.timeline.contentTypes.video',
  image: 'features.timeline.contentTypes.image',
  statement: 'features.timeline.contentTypes.statement',
  todo: 'features.timeline.contentTypes.todo',
  blog: 'features.timeline.contentTypes.blog',
  payment: 'features.timeline.contentTypes.payment',
  action: 'features.timeline.contentTypes.action',
  workflow: 'features.timeline.contentTypes.workflow',
  user: 'features.timeline.contentTypes.user',
  studio: 'features.timeline.contentTypes.studio',
};
