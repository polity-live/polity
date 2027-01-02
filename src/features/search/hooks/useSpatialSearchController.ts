import { sameBounds, inMapBounds } from '@/features/shared/logic/mapBounds';
import { useZeroVirtualizer } from '@rocicorp/zero-virtual/react';
import { useQuery } from '@/zero/observed-query';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { translate as translateText } from '@/features/shared/hooks/use-translation';
import { usePolityHistoryScrollState } from '@/features/shared/virtualization';
import { queries } from '@/zero/queries';
import { searchDocumentPageArgs } from '@/zero/shared/search-query-helpers';
import {
  GERMANY_CENTER,
  GERMANY_SEARCH_BOUNDS,
  mapSearchDocumentToSpatialItem,
  type SearchBounds,
  type SearchSpatialItem,
} from '../logic/searchSpatial';
import type {
  SearchDocument,
  SearchListContext,
  SearchStart,
} from '../types/search-document.types';
import { SEARCH_CARD_HEIGHT } from '../ui/VirtualSearchGridView';
import { searchMasonryLayout } from '../logic/searchMasonryLayout';
import { useStableSearchListContext } from './useStableSearchListContext';

export interface SpatialSearchListCell {
  lane?: number;
  key: string | number;
  index: number;
  document?: SearchDocument | null;
}

function toStartRow(document: SearchDocument): SearchStart {
  return {
    id: document.id,
    created_at: document.created_at,
    engagement_score: document.engagement_score,
    trending_score: document.trending_score,
  };
}

function getRowKey(document: SearchDocument) {
  return document.id;
}

function isSpatialItem(item: SearchSpatialItem | null): item is SearchSpatialItem {
  return item !== null;
}

function averageCenter(items: SearchSpatialItem[]): [number, number] {
  if (items.length === 0) return GERMANY_CENTER;

  const totals = items.reduce(
    (sum, item) => ({
      latitude: sum.latitude + item.coordinates.latitude,
      longitude: sum.longitude + item.coordinates.longitude,
    }),
    { latitude: 0, longitude: 0 }
  );

  return [totals.latitude / items.length, totals.longitude / items.length];
}

interface UseSpatialSearchControllerOptions {
  context: SearchListContext;
  permalinkID?: string | null;
  onTotalChange?: (total: number | null) => void;
}

export function useSpatialSearchController({
  context,
  permalinkID,
  onTotalChange,
}: UseSpatialSearchControllerOptions) {
  const parentRef = useRef<HTMLDivElement>(null);
  const [lanes, setLanes] = useState(1);
  useLayoutEffect(() => {
    const el = parentRef.current;
    if (!el) return;
    const update = () => setLanes(Math.max(1, Math.min(4, Math.floor(el.clientWidth / 320))));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const [bounds, setBounds] = useState<SearchBounds>(GERMANY_SEARCH_BOUNDS);
  const [activeDocumentId, setActiveDocumentId] = useState<string | null>(permalinkID ?? null);
  const [scrollState, setScrollState] =
    usePolityHistoryScrollState<SearchStart>('search-spatial-list');

  const spatialContext = useStableSearchListContext({ ...context, bounds });

  const listContextParams = spatialContext;

  const getPageQuery = useCallback(
    ({
      limit,
      start,
      dir,
      settled,
    }: {
      limit: number;
      start: SearchStart | null;
      dir: 'forward' | 'backward';
      settled: boolean;
    }) => {
      const ttl = settled ? ('5m' as const) : ('none' as const);

      return {
        query: queries.search.searchDocumentPage(
          searchDocumentPageArgs(spatialContext, { limit, start, dir })
        ) as any,
        options: { ttl },
      };
    },
    [spatialContext]
  );

  const getSingleQuery = useCallback(({ id, settled }: { id: string; settled: boolean }) => {
    const ttl = settled ? ('5m' as const) : ('none' as const);

    return {
      query: queries.search.searchDocumentById({ id }) as any,
      options: { ttl },
    };
  }, []);

  const { items, scrollToItem, complete, rowsEmpty, total } = useZeroVirtualizer<
    SearchListContext,
    SearchDocument,
    SearchStart
  >({
    listContextParams,
    getScrollElement: useCallback(() => parentRef.current, []),
    estimateSize: useCallback(() => SEARCH_CARD_HEIGHT, []),
    overscan: 2,
    lanes,
    layout: searchMasonryLayout,
    minPageSize: 8,
    getPageQuery,
    getSingleQuery,
    getRowKey,
    toStartRow,
    permalinkID,
    scrollState,
    onScrollStateChange: setScrollState,
    settleTime: 750,
  });

  const [rawMapRows = []] = useQuery(
    queries.search.searchDocumentPage(
      searchDocumentPageArgs(spatialContext, {
        limit: 200,
        start: null,
        dir: 'forward',
      })
    ) as any
  );
  const mapRows = rawMapRows as SearchDocument[];

  const mapItems = useMemo(
    () => mapRows.map(mapSearchDocumentToSpatialItem).filter(isSpatialItem),
    [mapRows]
  );
  const activeMapItem = mapItems.find(item => item.id === activeDocumentId) ?? null;
  const mapCenter = useMemo(() => averageCenter(mapItems), [mapItems]);

  useEffect(() => {
    onTotalChange?.(total ?? null);
  }, [listContextParams, onTotalChange, total]);

  const handleBoundsChange = useCallback((nextBounds: SearchBounds) => {
    setBounds(currentBounds =>
      sameBounds(currentBounds, nextBounds) ? currentBounds : nextBounds
    );
  }, []);

  const scrollToDocument = useCallback(
    (documentId: string) => {
      const row = Array.from(
        parentRef.current?.querySelectorAll<HTMLElement>('[data-search-document-id]') ?? []
      ).find(element => element.dataset.searchDocumentId === documentId);
      if (row) row.scrollIntoView({ block: 'nearest' });
      else scrollToItem(documentId, { align: 'start' });
    },
    [scrollToItem]
  );

  // flyTo changes the query bounds after the marker click. Reveal the
  // selected result in that new list once, without following later pans.
  const pendingMarker = useRef<SearchSpatialItem | null>(null);
  useEffect(() => {
    const marker = pendingMarker.current;
    if (!marker) return;
    pendingMarker.current = null;
    if (!inMapBounds(bounds, marker.coordinates)) return;
    scrollToItem(marker.id, { align: 'start' });
  }, [bounds, scrollToItem]);

  const handleMapItemSelect = useCallback(
    (documentId: string) => {
      pendingMarker.current = mapItems.find(item => item.id === documentId) ?? null;
      setActiveDocumentId(documentId);
      scrollToDocument(documentId);
    },
    [scrollToDocument, mapItems]
  );

  const handleDocumentSelect = useCallback((document: SearchDocument) => {
    pendingMarker.current = null;
    setActiveDocumentId(document.id);
  }, []);

  const cells = useMemo<SpatialSearchListCell[]>(
    () =>
      items.map(item => ({
        key: item.key,
        index: item.index,
        lane: item.lane,
        document: item.row,
      })),
    [items]
  );

  return {
    parentRef,
    cells,
    lanes,
    rowsEmpty,
    isComplete: complete,
    emptyLabel: translateText('generated.inline.1110_keine_ergebnisse_2c33e7bb'),
    mapItems,
    activeMapItem,
    activeDocumentId,
    mapCenter,
    onBoundsChange: handleBoundsChange,
    onMapItemSelect: handleMapItemSelect,
    onActiveDocumentChange: setActiveDocumentId,
    onDocumentSelect: handleDocumentSelect,
  };
}

export type SpatialSearchController = ReturnType<typeof useSpatialSearchController>;
