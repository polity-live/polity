import {
  laneAttributes,
  rowAttributes,
  type ZeroVirtualizerResult,
} from '@rocicorp/zero-virtual/react';
import type { Key, RefObject } from 'react';

import { studioCover } from '@/features/shared/logic/studioCover';
import { Button } from '@/features/shared/ui/ui/button';
import { Card } from '@/features/shared/ui/ui/card';
import type { SearchDocument } from '../types/search-document.types';
import { SearchResultCard } from './SearchResultCard';
import { CompactSearchRow } from './CompactSearchRow';
import { usePreviewGestures } from '@/features/shared/hooks/usePreviewGestures';
import { PreviewButton } from '@/features/shared/ui/preview/WorkspacePreview';
import { handleWorkspaceListKeyDown } from '@/features/shared/ui/preview/list-keyboard';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { getSearchDocumentHref } from '../logic/searchResultHref';
import { handleSearchResultsKeyDown } from './searchResultsKeyboard';

import { searchLaneWeight, searchCoverStyle } from '../logic/masonryPresentation';

export const SEARCH_CARD_HEIGHT = 360;
export const SEARCH_GRID_GAP = 16;

export interface VirtualSearchGridCell {
  key: Key;
  index: number;
  top: number;
  left: number;
  width: number;
  document?: SearchDocument | null;
}

interface VirtualSearchGridViewProps {
  masonry?: { items: ZeroVirtualizerResult<SearchDocument>['items']; lanes: number };
  compact?: boolean;
  rowHeight?: number;
  parentRef: RefObject<HTMLDivElement | null>;
  cells: VirtualSearchGridCell[];
  totalHeight: number;
  showNewResults: boolean;
  rowsEmpty: boolean;
  isComplete: boolean;
  newResultsLabel: string;
  emptyLabel: string;
  onJumpToTop: () => void;
}

function SearchCardSkeleton({ compact = false }: { compact?: boolean }) {
  if (compact)
    return (
      <div aria-hidden className="border-border/60 flex h-full items-center gap-3 border-b px-3">
        <div className="bg-muted size-7 animate-pulse rounded" />
        <div className="flex-1 space-y-2">
          <div className="bg-muted h-3 w-2/3 animate-pulse rounded" />
          <div className="bg-muted h-2 w-1/2 animate-pulse rounded" />
        </div>
      </div>
    );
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
        <div className="mt-8 flex gap-2">
          <div className="bg-muted h-8 w-20 animate-pulse rounded-md" />
          <div className="bg-muted h-8 w-8 animate-pulse rounded-md" />
        </div>
      </div>
    </Card>
  );
}

function renderCard(cell: { document: SearchDocument }) {
  return (
    <>
      <SearchResultCard document={cell.document} />
      <div className="bg-card absolute top-2 right-2 z-10 rounded-full">
        <PreviewButton href={getSearchDocumentHref(cell.document)} />
      </div>
    </>
  );
}

export function SearchMasonryCards({
  items,
  lanes,
  activeDocumentId,
  renderAction,
}: {
  items: readonly {
    index: number;
    key: string | number;
    lane?: number;
    row?: SearchDocument | null;
  }[];
  lanes: number;
  activeDocumentId?: string | null;
  renderAction?: (document: SearchDocument) => React.ReactNode;
}) {
  return (
    <div
      data-search-masonry={lanes}
      data-arrow-keys="local"
      className="flex items-start px-1 pt-1 pb-5"
      style={{ gap: SEARCH_GRID_GAP }}
    >
      {Array.from({ length: lanes }, (_, lane) => (
        <div
          key={lane}
          {...laneAttributes(lane)}
          className="flex min-w-0 flex-col"
          style={{ gap: SEARCH_GRID_GAP, flex: searchLaneWeight(lane, lanes) }}
        >
          {items
            .filter(item => (item.lane ?? 0) === lane)
            .map(({ index, key, row }) => (
              <div
                key={key}
                {...rowAttributes(index, key)}
                data-index={index}
                data-search-featured={searchLaneWeight(lane, lanes) > 1 || undefined}
                data-search-format={index % 3}
                {...(row?.entity_type === 'studio' && studioCover(row.entity_id || row.id))}
                style={searchCoverStyle(row)}
                data-search-document-id={row?.id}
                className={
                  row && row.id === activeDocumentId
                    ? 'ring-primary bg-primary/5 relative min-w-0 rounded-[var(--ui-card-radius)] ring-2'
                    : 'relative min-w-0'
                }
              >
                {row ? (
                  <>
                    {renderCard({ document: row })}
                    {renderAction?.(row)}
                  </>
                ) : (
                  <div aria-hidden="true">
                    <SearchCardSkeleton />
                  </div>
                )}
              </div>
            ))}
        </div>
      ))}
    </div>
  );
}

export function VirtualSearchGridView({
  masonry,
  compact = false,
  rowHeight = SEARCH_CARD_HEIGHT,
  parentRef,
  cells,
  totalHeight,
  showNewResults,
  rowsEmpty,
  isComplete,
  newResultsLabel,
  emptyLabel,
  onJumpToTop,
}: VirtualSearchGridViewProps) {
  const { t } = useTranslation();
  const previewGestures = usePreviewGestures();

  return (
    <div className="relative h-full min-h-0">
      {showNewResults ? (
        <div className="pointer-events-none absolute inset-x-0 top-3 z-20 flex justify-center">
          <Button
            data-action-id="search.virtual-grid.jump-to-top"
            presentation="floatingShadow"
            className="pointer-events-auto"
            size="sm"
            onClick={onJumpToTop}
          >
            {newResultsLabel}
          </Button>
        </div>
      ) : null}

      <div
        ref={parentRef}
        data-testid="search-results-scroll"
        role="region"
        aria-label={t('features.search.results.region')}
        tabIndex={0}
        className="scrollbar-hide focus-visible:outline-ring h-full min-h-0 overflow-auto pr-1 focus-visible:outline-2 focus-visible:-outline-offset-2"
        data-workspace-list
        {...previewGestures}
        onKeyDown={event => {
          handleSearchResultsKeyDown(event);
          handleWorkspaceListKeyDown(event);
        }}
      >
        {rowsEmpty && isComplete ? (
          <div className="text-muted-foreground flex h-64 items-center justify-center rounded-lg border border-dashed text-sm">
            {emptyLabel}
          </div>
        ) : masonry ? (
          <SearchMasonryCards {...masonry} />
        ) : (
          <div className="relative" style={{ height: totalHeight }}>
            {cells.map(cell => (
              <div
                key={cell.key}
                data-index={cell.index}
                data-search-document-id={cell.document?.id}
                className="absolute"
                style={{
                  height: rowHeight,
                  width: cell.width,
                  left: cell.left,
                  top: cell.top,
                }}
              >
                <div className="h-full">
                  {cell.document ? (
                    compact ? (
                      <CompactSearchRow document={cell.document}>
                        <SearchResultCard document={cell.document} />
                      </CompactSearchRow>
                    ) : (
                      renderCard({ document: cell.document })
                    )
                  ) : (
                    <SearchCardSkeleton compact={compact} />
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
