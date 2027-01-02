import type { SearchDocument } from '../types/search-document.types';

// The full-text index includes status codes, names and other matching terms.
// Only the projection's public summary is intended for display.
export function searchSummary(document: Pick<SearchDocument, 'summary' | 'title'>) {
  const summary = document.summary?.trim();
  return summary && summary !== document.title.trim() ? summary : undefined;
}
