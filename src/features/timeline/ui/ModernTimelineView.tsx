'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { sameBounds, inMapBounds, type MapBounds } from '@/features/shared/logic/mapBounds';
import { scrollRailItemIntoView } from '../logic/scrollRailItemIntoView';

import { MapPinned, Sparkles } from 'lucide-react';

import { Button } from '@/features/shared/ui/ui/button';
import { DecisionTerminal } from '@/features/decision-terminal/ui/DecisionTerminal';
import { cn } from '@/features/shared/utils/utils';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { CIVIC_TIMELINE_CONTENT_TYPES, groupCivicTimelineItems } from '../logic/civicTimeline';
import type { UseTimelinePageReturn } from '../hooks/useTimelinePage';
import { CivicTimelineMap } from './CivicTimelineMap';
import { TimelineResultCards } from './TimelineResultCards';
import { CivicTimelineRail } from './CivicTimelineRail';
import { TimelineFilterPanel } from './TimelineFilterPanel';
import { TimelineHeader } from './TimelineHeader';
import { SmartLink } from '@/features/shared/ui/navigation/SmartLink';
import { useSwipeNavigation } from '@/features/shared/hooks/useSwipeNavigation';
import { StatementStoryCarousel } from '@/features/statements/ui/StatementStoryCarousel';

export interface ModernTimelineViewProps extends UseTimelinePageReturn {
  className?: string;
  virtualizeTimeline?: boolean;
  mapVisible?: boolean;
  onMapVisibilityChange?: (visible: boolean) => void;
}

export function ModernTimelineView({
  className,
  virtualizeTimeline = false,
  mapVisible,
  onMapVisibilityChange,
  userId,
  mode,
  setMode,
  filters,
  setContentTypes,
  toggleContentType,
  setDateRange,
  toggleTopic,
  setEngagement,
  showFilterPanel,
  setShowFilterPanel,
  radiusKm,
  setRadiusKm,
  activeItemId,
  setActiveItemId,
  railPermalinkId,
  decisionTerminal,
  civicTimeline,
  activeFilterCount,
  hasActiveFilters,
  handleSortChange,
  handleResetFilters,
  handleMapItemSelect,
  handleRailItemSelect,
}: ModernTimelineViewProps) {
  const { t } = useTranslation();
  const filterTrigger = useRef<HTMLButtonElement>(null);
  const [localMapVisible, setLocalMapVisible] = useState(false);
  const [selectedMapItemId, setSelectedMapItemId] = useState<string>();
  const showMap = mapVisible ?? localMapVisible;
  const hasMap = showMap && civicTimeline.mapItems.length > 0;
  const [bounds, setBounds] = useState<MapBounds | null>(null);
  const pendingMarker = useRef<{ id: string; previous: MapBounds | null } | null>(null);
  const onBoundsChange = useCallback((next: MapBounds) => {
    const settlingSelection = !!pendingMarker.current;
    setBounds(current =>
      !settlingSelection && current && sameBounds(current, next) ? current : next
    );
  }, []);
  const viewport = hasMap && mode === 'timeline' ? bounds : null;
  // Keep all pins mounted, even when the visible area contains no activity.
  const visibleItems = useMemo(
    () =>
      viewport
        ? civicTimeline.mapItems.filter(item => inMapBounds(viewport, item.coordinates))
        : civicTimeline.mapItems,
    [viewport, civicTimeline.mapItems]
  );
  const sections = useMemo(
    () => (viewport ? groupCivicTimelineItems(visibleItems) : civicTimeline.sections),
    [viewport, visibleItems, civicTimeline.sections]
  );
  const discoverCount = viewport
    ? visibleItems.filter(item => item.isDiscover).length
    : civicTimeline.discoverCount;
  useEffect(() => {
    if (!hasMap || mode !== 'timeline') {
      pendingMarker.current = null;
      setBounds(null);
      setSelectedMapItemId(undefined);
    }
  }, [hasMap, mode]);
  // The selected row may change position once flyTo settles. Reveal it once,
  // then leave later pans and ordinary scrolling entirely under user control.
  useEffect(() => {
    const pending = pendingMarker.current;
    if (!pending || !viewport || pending.previous === viewport) return;
    pendingMarker.current = null;
    if (visibleItems.some(item => item.id === pending.id))
      scrollRailItemIntoView(pending.id, 'instant');
  }, [viewport, visibleItems]);
  const selectedMapItem = showMap
    ? visibleItems.find(item => item.id === selectedMapItemId)
    : undefined;
  // The paged feed supports types and dates. The civic sections also resolve topics and distance.
  const useFilteredSections =
    !!viewport ||
    filters.topics.length > 0 ||
    (radiusKm !== 'all' && !!civicTimeline.userCoordinates);
  const { handlers: timelineModeSwipeHandlers } = useSwipeNavigation({
    canSwipePrev: mode === 'decisions',
    canSwipeNext: mode === 'timeline',
    onSwipePrev: () => setMode('timeline'),
    onSwipeNext: () => setMode('decisions'),
    keyboardMode: 'global',
    excludeSelector: '[role="dialog"], [role="alertdialog"], [data-slot="timeline-mode"], summary',
  });

  if (!userId) {
    return null;
  }

  if (mode === 'decisions') {
    return (
      <div
        className={cn('space-y-3', className)}
        style={{ touchAction: 'pan-y pinch-zoom' }}
        {...timelineModeSwipeHandlers}
      >
        <TimelineHeader
          mode={mode}
          onModeChange={setMode}
          sortBy={filters.sortBy}
          onSortChange={handleSortChange}
          decisionsBadge={decisionTerminal.urgentCount}
          showTitle={false}
        />
        <DecisionTerminal
          decisions={decisionTerminal.decisions}
          isLoading={decisionTerminal.isLoading}
        />
      </div>
    );
  }

  return (
    <div
      className={cn('space-y-3', className)}
      style={{ touchAction: 'pan-y pinch-zoom' }}
      {...timelineModeSwipeHandlers}
    >
      <TimelineHeader
        mode={mode}
        onModeChange={setMode}
        sortBy={filters.sortBy}
        onSortChange={handleSortChange}
        onFilterClick={() => setShowFilterPanel(current => !current)}
        filterTriggerRef={filterTrigger}
        activeFilterCount={activeFilterCount}
        decisionsBadge={decisionTerminal.urgentCount}
        showSort={false}
        showTitle={false}
        filtersOpen={showFilterPanel}
        actions={
          <div className="text-muted-foreground flex items-center gap-2 text-xs">
            <Button
              variant="ghost"
              size="icon"
              type="button"
              aria-pressed={showMap}
              aria-label={t(showMap ? 'common.workspace.hideMap' : 'common.workspace.showMap')}
              title={t(showMap ? 'common.workspace.hideMap' : 'common.workspace.showMap')}
              data-action-id="timeline.map.toggle"
              onClick={() => {
                setLocalMapVisible(!showMap);
                onMapVisibilityChange?.(!showMap);
              }}
            >
              <MapPinned className="size-4" />
            </Button>
            <span className="inline-flex items-center whitespace-nowrap">
              {t('features.timeline.around.mappedCount', {
                count: visibleItems.length,
                defaultValue: '{{count}} mapped',
              })}
            </span>
            {discoverCount > 0 ? (
              <span className="inline-flex items-center whitespace-nowrap">
                <Sparkles className="mr-1.5 h-3.5 w-3.5" />
                {t('features.timeline.around.discoverCount', {
                  count: discoverCount,
                  defaultValue: '{{count}} discover',
                })}
              </span>
            ) : null}
          </div>
        }
      />

      {showFilterPanel ? (
        <TimelineFilterPanel
          open={showFilterPanel}
          onClose={() => setShowFilterPanel(false)}
          onCloseAutoFocus={event => {
            if (!filterTrigger.current) return;
            event.preventDefault();
            filterTrigger.current.focus();
          }}
          contentTypes={filters.contentTypes}
          contentTypeOptions={CIVIC_TIMELINE_CONTENT_TYPES}
          onContentTypesChange={setContentTypes}
          onContentTypeToggle={toggleContentType}
          dateRange={filters.dateRange}
          onDateRangeChange={setDateRange}
          topics={filters.topics}
          availableTopics={civicTimeline.availableTopics}
          onTopicToggle={toggleTopic}
          engagement={filters.engagement}
          onEngagementChange={setEngagement}
          onResetFilters={handleResetFilters}
          hasActiveFilters={hasActiveFilters}
          radiusKm={radiusKm}
          onRadiusChange={setRadiusKm}
          hasRadiusLocation={!!civicTimeline.userCoordinates}
          showEngagement={false}
        />
      ) : null}

      <div data-slot="timeline-story-strip" className="empty:hidden">
        <StatementStoryCarousel />
      </div>

      <div
        className={cn(
          'grid min-w-0 grid-cols-1 gap-4',
          hasMap && 'lg:min-h-[calc(100dvh-1rem)] lg:grid-cols-[minmax(320px,420px)_minmax(0,1fr)]'
        )}
        data-testid="timeline-map-rail-grid"
      >
        {showMap && civicTimeline.mapItems.length === 0 ? (
          <p role="status" className="text-muted-foreground text-sm">
            {t('common.workspace.noMappedActivity')}
          </p>
        ) : null}
        {hasMap ? (
          <div
            className="max-w-full min-w-0 lg:sticky lg:top-4 lg:self-start"
            data-swipe-lock
            data-testid="timeline-map-column"
          >
            <CivicTimelineMap
              items={civicTimeline.mapItems}
              onBoundsChange={onBoundsChange}
              focusedItemId={selectedMapItemId ?? null}
              activeItemId={activeItemId}
              onActiveItemChange={setActiveItemId}
              onItemSelect={item => {
                const previous = selectedMapItem?.coordinates;
                pendingMarker.current =
                  previous &&
                  previous.latitude === item.coordinates?.latitude &&
                  previous.longitude === item.coordinates?.longitude
                    ? null
                    : { id: item.id, previous: viewport };
                setSelectedMapItemId(item.id);
                handleMapItemSelect(item);
              }}
            />
            {!civicTimeline.userCoordinates ? (
              <div className="bg-muted/30 text-muted-foreground mt-2 rounded-lg border px-3 py-2 text-xs">
                {t('features.timeline.around.noUserLocation', {
                  defaultValue:
                    'Add a location to your profile to make nearby activity more precise.',
                })}
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="max-w-full min-w-0" data-testid="timeline-rail-column">
          <div className="min-w-0" data-testid="timeline-rail-surface">
            <TimelineResultCards
              documents={civicTimeline.cardDocuments}
              contentTypes={filters.contentTypes}
            >
              <CivicTimelineRail
                sections={sections}
                activeItemId={activeItemId}
                selectedMapItem={
                  selectedMapItem?.id.startsWith('timeline-event:') ? undefined : selectedMapItem
                }
                isLoading={civicTimeline.isLoading}
                onActiveItemChange={setActiveItemId}
                onItemSelect={handleRailItemSelect}
                queryContext={
                  virtualizeTimeline && filters.contentTypes.length > 0 && !useFilteredSections
                    ? {
                        contentTypes: filters.contentTypes,
                        dateRange: filters.dateRange,
                        followedEntityIds: civicTimeline.followedEntityIds,
                        permalinkId: railPermalinkId,
                      }
                    : undefined
                }
              />
            </TimelineResultCards>
          </div>

          {civicTimeline.items.length > 0 ? (
            <div className="mt-6 flex justify-center">
              <Button data-action-scope="presentation" variant="outline" asChild>
                <SmartLink
                  data-action-id="timeline.empty.search.open"
                  data-action-kind="navigation"
                  href="/search"
                >
                  {t('features.timeline.discoverContent', {
                    defaultValue: 'Discover Content',
                  })}
                </SmartLink>
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
