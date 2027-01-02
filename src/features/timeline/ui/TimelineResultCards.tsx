'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { SearchCardStateProvider } from '@/features/search/SearchCardStateProvider';
import { searchCoverStyle } from '@/features/search/logic/masonryPresentation';
import type { SearchDocument } from '@/features/search/types/search-document.types';
import { SearchResultCard } from '@/features/search/ui/SearchResultCard';
import { useQuery } from '@/zero/observed-query';
import { queries } from '@/zero/queries';
import { AgendaItemTimelineCard } from './cards/AgendaItemTimelineCard';
import type { CivicTimelineItem } from '../logic/civicTimeline';

type Documents = ReadonlyMap<string, SearchDocument>;
const CardDocuments = createContext<Documents | null>(null);

export function TimelineResultCards({
  children,
  documents,
  contentTypes,
}: {
  children: ReactNode;
  documents?: Documents;
  contentTypes: readonly string[];
}) {
  if (!documents) return children;
  return (
    <SearchCardStateProvider contentTypes={contentTypes}>
      <CardDocuments.Provider value={documents}>{children}</CardDocuments.Provider>
    </SearchCardStateProvider>
  );
}

export interface TimelineCardResult {
  title: string;
  summary?: string | null;
  document?: SearchDocument;
  card: ReactNode;
}

type RenderItem = (result?: TimelineCardResult) => ReactNode;

function searchResult(document: SearchDocument): TimelineCardResult {
  return {
    title: document.title,
    summary: document.summary,
    document,
    card: (
      <div style={searchCoverStyle(document)}>
        <SearchResultCard document={document} />
      </div>
    ),
  };
}

function IndexedItem({ id, children }: { id: string; children: RenderItem }) {
  const [row] = useQuery(queries.search.searchDocumentById({ id }));
  const result = row as SearchDocument | undefined;
  return children(result?.id === id ? searchResult(result) : undefined);
}

// Reuse discovery results. Only mounted feed entries outside that page need a lookup.
// The timeline event and its subject have different index keys.
export function TimelineResult({
  item,
  children,
}: {
  item: CivicTimelineItem;
  children: RenderItem;
}) {
  const documents = useContext(CardDocuments);
  if (!documents || !item.entityId || item.type === 'workflow') return children();
  if (item.type === 'agenda_item') {
    return children({
      title: item.title,
      summary: item.description,
      card: (
        <div className="polity-result">
          <AgendaItemTimelineCard
            href={item.href}
            agendaItem={{
              id: item.entityId,
              title: item.title,
              description: item.description,
              status: item.status,
              scheduledTime: item.startDate,
            }}
          />
        </div>
      ),
    });
  }
  const id = `${item.type}:${item.entityId}`;
  const result = documents.get(id);
  return result ? children(searchResult(result)) : <IndexedItem id={id}>{children}</IndexedItem>;
}
