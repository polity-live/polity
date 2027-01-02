import { wikiCover } from '@/features/shared/logic/wikiCover';
import type { CSSProperties } from 'react';
import type { SearchDocument } from '../types/search-document.types';

// Zero owns lane membership and positioning. Vary width by lane, never by
// mounted row order, so recycling a page cannot move the remaining cards.
export function searchLaneWeight(lane: number, count: number) {
  if (count < 2) return 1;
  if (count === 2) return lane === 0 ? 1.18 : 1;
  return lane === 1 ? 1.44 : 1;
}

export function searchCoverStyle(row?: SearchDocument | null) {
  if (!row?.image_url || !['group', 'event', 'amendment'].includes(row.entity_type ?? '')) return;
  const src = row.image_url.trim();
  if (
    !/^(?:https?:\/\/|\/(?!\/))/.test(src) ||
    Array.from(src).some(char => char.charCodeAt(0) < 32)
  )
    return;
  return {
    '--result-cover': 'url(' + JSON.stringify(src) + ')',
    ...(!src.startsWith('/') && {
      '--result-cover-fallback': 'url(' + JSON.stringify(wikiCover(row.entity_id || row.id)) + ')',
    }),
  } as CSSProperties;
}
