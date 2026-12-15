import type { TodoLinks } from '../types/todo.types';

export const TODO_LINK_KINDS = ['event', 'amendment'] as const;

export function getTodoLinkUpdates(links?: TodoLinks) {
  return {
    ...(links?.event !== undefined ? { event_id: links.event?.id ?? null } : {}),
    ...(links?.amendment !== undefined ? { amendment_id: links.amendment?.id ?? null } : {}),
  };
}
