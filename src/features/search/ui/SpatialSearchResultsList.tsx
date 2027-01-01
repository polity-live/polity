import { rowAttributes } from '@rocicorp/zero-virtual/react';
import { MapPin } from 'lucide-react';
import type { CSSProperties, RefObject } from 'react';

import { cn } from '@/features/shared/utils/utils';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { Button } from '@/features/shared/ui/ui/button';
import { Card } from '@/features/shared/ui/ui/card';
import { ZeroVirtualSpacer } from '@/features/shared/virtualization';
import type { SearchDocument } from '../types/search-document.types';
import type { SpatialSearchListCell } from '../hooks/useSpatialSearchController';
import {
  SPATIAL_SEARCH_MAP_ACTION_HEIGHT,
  SPATIAL_SEARCH_RESULT_HEIGHT,
} from './VirtualSearchGridView';
import { SearchResultCard } from './SearchResultCard';
import { handleSearchResultsKeyDown } from './searchResultsKeyboard';

interface SpatialSearchResultsListProps {
  parentRef: RefObject<HTMLDivElement | null>;
  cells: SpatialSearchListCell[];
  spaceBefore: number;
  spaceAfter: number;
  rowsEmpty: boolean;
  isComplete: boolean;
  emptyLabel: string;
  activeDocumentId?: string | null;
  onDocumentSelect: (document: SearchDocument) => void;
}

function SpatialSearchCardSkeleton() {
  return (
    <Card surface="search" shape="xl" className="h-full overflow-hidden">
      <div className="bg-muted/80 h-24 animate-pulse p-4">
        <div className="bg-background/70 h-5 w-2/3 rounded" />
        <div className="bg-background/60 mt-2 h-3 w-1/2 rounded" />
      </div>
      <div className="space-y-3 p-4">
        <div className="bg-muted h-4 animate-pulse rounded" />
        <div className="bg-muted h-4 w-5/6 animate-pulse rounded" />
        <div className="flex gap-2 pt-1">
          <div className="bg-muted h-5 w-16 animate-pulse rounded" />
          <div className="bg-muted h-5 w-20 animate-pulse rounded" />
        </div>
      </div>
    </Card>
  );
}

export function SpatialSearchResultsList({
  parentRef,
  cells,
  spaceBefore,
  spaceAfter,
  rowsEmpty,
  isComplete,
  emptyLabel,
  activeDocumentId,
  onDocumentSelect,
}: SpatialSearchResultsListProps) {
  const { t } = useTranslation();

  return (
    <div
      ref={parentRef}
      className="scrollbar-hide focus-visible:outline-ring h-[70dvh] min-h-[420px] overflow-auto pr-1 focus-visible:outline-2 focus-visible:-outline-offset-2 lg:h-full lg:min-h-0"
      data-testid="spatial-search-results-list"
      role="region"
      aria-label={t('features.search.results.region')}
      tabIndex={0}
      onKeyDown={handleSearchResultsKeyDown}
    >
      {rowsEmpty && isComplete ? (
        <div className="text-muted-foreground flex h-64 items-center justify-center rounded-lg border border-dashed text-sm">
          {emptyLabel}
        </div>
      ) : (
        <div className="space-y-4">
          <ZeroVirtualSpacer position="before" size={spaceBefore} />
          {cells.map((cell, itemPosition) => {
            const result = cell.document;
            const isActive = result?.id === activeDocumentId;

            return (
              <div
                key={cell.key}
                {...rowAttributes(cell.index, cell.key)}
                style={{
                  height: SPATIAL_SEARCH_RESULT_HEIGHT,
                  marginTop: itemPosition === 0 ? 0 : undefined,
                }}
              >
                <div
                  data-search-document-id={result?.id}
                  className={cn(
                    'civic-load-card-reveal flex h-full flex-col rounded-2xl border p-1 transition-colors',
                    isActive ? 'border-primary bg-primary/5' : 'border-transparent bg-transparent'
                  )}
                  style={
                    {
                      '--civic-load-index': Math.min(cell.index, 11),
                    } as CSSProperties
                  }
                >
                  {result ? (
                    <>
                      <div className="min-h-0 flex-1">
                        <SearchResultCard document={result} />
                      </div>
                      <div
                        className="flex shrink-0 items-center justify-end px-1"
                        style={{ height: SPATIAL_SEARCH_MAP_ACTION_HEIGHT }}
                      >
                        <Button
                          type="button"
                          size="sm"
                          variant={isActive ? 'secondary' : 'outline'}
                          data-action-id="search.spatial-result.select"
                          aria-label={t('features.search.showOnMap', { title: result.title })}
                          aria-pressed={isActive}
                          onClick={() => onDocumentSelect(result)}
                        >
                          <MapPin aria-hidden="true" />
                          {t('features.search.showMapAction')}
                        </Button>
                      </div>
                    </>
                  ) : (
                    <div aria-hidden className="h-full">
                      <SpatialSearchCardSkeleton />
                    </div>
                  )}
                </div>
              </div>
            );
          })}
          <ZeroVirtualSpacer position="after" size={spaceAfter} />
        </div>
      )}
    </div>
  );
}
