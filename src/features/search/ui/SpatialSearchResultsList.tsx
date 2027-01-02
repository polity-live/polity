import { MapPin } from 'lucide-react';
import type { RefObject } from 'react';

import { usePreviewGestures } from '@/features/shared/hooks/usePreviewGestures';
import { handleWorkspaceListKeyDown } from '@/features/shared/ui/preview/list-keyboard';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { Button } from '@/features/shared/ui/ui/button';
import type { SearchDocument } from '../types/search-document.types';
import type { SpatialSearchListCell } from '../hooks/useSpatialSearchController';
import { SearchMasonryCards } from './VirtualSearchGridView';
import { handleSearchResultsKeyDown } from './searchResultsKeyboard';

interface SpatialSearchResultsListProps {
  parentRef: RefObject<HTMLDivElement | null>;
  cells: SpatialSearchListCell[];
  lanes: number;
  rowsEmpty: boolean;
  isComplete: boolean;
  emptyLabel: string;
  activeDocumentId?: string | null;
  onDocumentSelect: (document: SearchDocument) => void;
}

export function SpatialSearchResultsList({
  parentRef,
  cells,
  lanes,
  rowsEmpty,
  isComplete,
  emptyLabel,
  activeDocumentId,
  onDocumentSelect,
}: SpatialSearchResultsListProps) {
  const { t } = useTranslation();
  const gestures = usePreviewGestures();

  return (
    <div
      ref={parentRef}
      className="scrollbar-hide focus-visible:outline-ring h-[70dvh] min-h-[420px] overflow-auto pr-1 focus-visible:outline-2 focus-visible:-outline-offset-2 lg:h-full lg:min-h-0"
      data-testid="spatial-search-results-list"
      role="region"
      aria-label={t('features.search.results.region')}
      tabIndex={0}
      data-workspace-list
      {...gestures}
      onKeyDown={event => {
        handleSearchResultsKeyDown(event);
        handleWorkspaceListKeyDown(event);
      }}
    >
      {rowsEmpty && isComplete ? (
        <div className="text-muted-foreground flex h-64 items-center justify-center rounded-lg border border-dashed text-sm">
          {emptyLabel}
        </div>
      ) : (
        <SearchMasonryCards
          lanes={lanes}
          items={cells.map(cell => ({ ...cell, row: cell.document }))}
          activeDocumentId={activeDocumentId}
          renderAction={result => (
            <div className="mt-1 flex justify-end">
              <Button
                type="button"
                size="sm"
                variant={result.id === activeDocumentId ? 'secondary' : 'ghost'}
                data-action-id="search.spatial-result.select"
                aria-label={t('features.search.showOnMap', { title: result.title })}
                aria-pressed={result.id === activeDocumentId}
                onClick={() => onDocumentSelect(result)}
              >
                <MapPin aria-hidden="true" />
                {t('features.search.showMapAction')}
              </Button>
            </div>
          )}
        />
      )}
    </div>
  );
}
