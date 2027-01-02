'use client';

import { EntityMark } from '@/features/shared/ui/collections/EntityMark';
import { usePreviewGestures } from '@/features/shared/hooks/usePreviewGestures';
import { PreviewButton } from '@/features/shared/ui/preview/WorkspacePreview';
import { handleWorkspaceListKeyDown } from '@/features/shared/ui/preview/list-keyboard';

import { useMemo, type CSSProperties } from 'react';

import { featureThemeClassName } from '@/features/shared/theme';
import { BadgeControl } from '@/features/shared/ui/status';
import { ArrowUpRight, Clock3, MapPin, Radio, Sparkles } from 'lucide-react';
import { Button } from '@/features/shared/ui/ui/button';
import { Skeleton } from '@/features/shared/ui/ui/skeleton';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { cn } from '@/features/shared/utils/utils';
import { CONTENT_TYPE_CONFIG } from '../constants/content-type-config';
import {
  formatDistanceKm,
  type CivicTimelineItem,
  type CivicTimelineReason,
  type CivicTimelineSection,
} from '../logic/civicTimeline';
import { SmartLink } from '@/features/shared/ui/navigation/SmartLink';
import { PolityZeroListView } from '@/features/shared/virtualization';
import { queries } from '@/zero/queries';
import { getTimelineDateBounds, mapTimelineEvent } from '../hooks/useCivicTimeline';
import type { DateRangeFilter } from '../hooks/useTimelineFilters';
import { TimelineResult, type TimelineCardResult } from './TimelineResultCards';
import { TodoLinkedTargets } from '@/features/todos/ui/TodoLinkedTargets';

interface CivicTimelineRailProps {
  sections: CivicTimelineSection[];
  activeItemId?: string | null;
  selectedMapItem?: CivicTimelineItem;
  isLoading?: boolean;
  onActiveItemChange?: (itemId: string | null) => void;
  onItemSelect?: (item: CivicTimelineItem) => void;
  queryContext?: {
    entityIds?: string[];
    followedEntityIds?: ReadonlySet<string>;
    contentTypes: string[];
    dateRange?: DateRangeFilter;
    permalinkId?: string;
  };
}

const REASON_LABELS: Record<CivicTimelineReason, string> = {
  subscribed: 'features.timeline.around.reasons.subscribed',
  member_context: 'features.timeline.around.reasons.memberContext',
  near_you: 'features.timeline.around.reasons.nearYou',
  interest_match: 'features.timeline.around.reasons.interestMatch',
  active_now: 'features.timeline.around.reasons.activeNow',
  popular_nearby: 'features.timeline.around.reasons.popularNearby',
  public_discovery: 'features.timeline.around.reasons.publicDiscovery',
  urgent_decision: 'features.timeline.around.reasons.urgentDecision',
};

const EMPTY_FOLLOWED_ENTITY_IDS = new Set<string>();

const REASON_FALLBACKS: Record<CivicTimelineReason, string> = {
  subscribed: 'Following',
  member_context: 'Connected',
  near_you: 'Near you',
  interest_match: 'Because of your interests',
  active_now: 'Active now',
  popular_nearby: 'Popular nearby',
  public_discovery: 'Discover',
  urgent_decision: 'Urgent',
};

const timeFormats = {
  de: new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' }),
  en: new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' }),
};
export function formatDateTime(value: Date, language: keyof typeof timeFormats = 'en') {
  return timeFormats[language].format(value);
}

export function getItemTime(item: CivicTimelineItem) {
  return item.startDate ?? item.timestamp;
}

export function getTypeIcon(item: CivicTimelineItem) {
  return CONTENT_TYPE_CONFIG[item.type]?.icon ?? Radio;
}

export function getReasonLabel(
  item: CivicTimelineItem,
  t: (
    key: string,
    paramsOrFallback?: string | Record<string, string | number | null | undefined>,
    fallback?: string
  ) => string
) {
  const matchedTag = item.reason === 'interest_match' ? item.reasonTags?.[0] : undefined;

  if (matchedTag) {
    return t('features.timeline.around.reasons.interestMatchTag', {
      tag: matchedTag,
      defaultValue: `Because of #${matchedTag}`,
    });
  }

  return t(REASON_LABELS[item.reason], {
    defaultValue: REASON_FALLBACKS[item.reason],
  });
}

function TimelineSkeleton() {
  return (
    <div className="space-y-3">
      {Array.from({ length: 5 }).map((_, index) => (
        <div key={index} className="rounded-lg border p-4">
          <div className="flex items-center gap-3">
            <Skeleton className="h-9 w-9 rounded-md" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          </div>
          <Skeleton className="mt-4 h-3 w-full" />
          <Skeleton className="mt-2 h-3 w-4/5" />
        </div>
      ))}
    </div>
  );
}

interface TimelineArticleProps {
  item: CivicTimelineItem;
  revealIndex: number;
  activeItemId?: string | null;
  onActiveItemChange?: (itemId: string | null) => void;
  onItemSelect?: (item: CivicTimelineItem) => void;
}

function TimelineArticle(props: TimelineArticleProps) {
  return (
    <TimelineResult item={props.item}>
      {result => <TimelineArticleContent {...props} result={result} />}
    </TimelineResult>
  );
}

function TimelineArticleContent({
  item,
  revealIndex,
  activeItemId,
  onActiveItemChange,
  onItemSelect,
  result,
}: TimelineArticleProps & { result?: TimelineCardResult }) {
  const { t, language } = useTranslation();
  const itemTime = getItemTime(item);
  const eventDay = item.type === 'event' && item.startDate ? item.startDate.getDate() : undefined;
  const isActive = activeItemId === item.id;
  const reasonLabel = getReasonLabel(item, t);
  const distanceLabel = formatDistanceKm(item.distanceKm);
  const showActor =
    item.actorName && item.actorName !== item.sourceName && !item.title.includes(item.actorName);
  const sourceHref = item.sourceHref ?? item.href;
  const showSourceLink =
    item.sourceName &&
    (item.sourceName !== item.title || sourceHref !== item.href) &&
    (!result ||
      sourceHref !== item.href ||
      (item.sourceName !== result.title && '@' + item.sourceName !== result.document?.subtitle));

  const showTitle = !result || result.title?.trim() !== item.title.trim();
  const description = item.description?.trim();
  const showDescription =
    description &&
    (!result ||
      (!result.summary?.trim().startsWith(description) &&
        description !== result.document?.search_text?.trim()));
  return (
    <article
      data-has-result={!!result || undefined}
      data-action-scope="presentation"
      data-timeline-item-id={item.id}
      data-entity-tone={item.type}
      data-workspace-row
      aria-current={isActive ? 'true' : undefined}
      onKeyDown={handleWorkspaceListKeyDown}
      className="relative min-w-0 px-2 py-3 transition-colors motion-reduce:transition-none sm:px-4 sm:py-4"
      style={{ '--civic-load-index': Math.min(revealIndex, 11) } as CSSProperties}
      onMouseEnter={() => onActiveItemChange?.(item.id)}
      onMouseLeave={() => onActiveItemChange?.(null)}
      onFocus={() => onActiveItemChange?.(item.id)}
      onClick={() => onActiveItemChange?.(item.id)}
    >
      <span
        className={cn(
          'border-background absolute top-7 -left-[17px] h-2.5 w-2.5 rounded-full border-2 sm:top-8',
          item.reason === 'urgent_decision'
            ? featureThemeClassName('timelineCivicTimelineRailDangerBackground')
            : item.isDiscover
              ? featureThemeClassName('timelineCivicTimelineRailInfoBackground')
              : featureThemeClassName('timelineCivicTimelineRailSuccessBackground')
        )}
      />
      <div
        data-slot="timeline-item-layout"
        className={cn(
          'grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-2 sm:gap-x-3',
          result && 'gap-x-0 sm:gap-x-0'
        )}
      >
        {!result && (
          <div
            data-slot="timeline-item-icon"
            className="col-start-1 row-start-1 mt-1 flex h-8 w-8 shrink-0 items-center justify-center"
          >
            <EntityMark type={item.type} day={eventDay} />
          </div>
        )}
        <div
          data-slot="timeline-item-content-column"
          className="contents min-w-0 sm:col-start-2 sm:row-start-1 sm:block"
        >
          <div
            data-slot="timeline-item-meta"
            data-urgent={item.reason === 'urgent_decision' || undefined}
            className="col-start-2 row-start-1 flex min-h-10 min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5"
          >
            <BadgeControl
              variant={item.reason === 'urgent_decision' ? 'destructive' : 'secondary'}
              className="max-w-full rounded-md break-words whitespace-normal"
            >
              {reasonLabel}
            </BadgeControl>
            <time
              dateTime={itemTime.toISOString()}
              className="text-muted-foreground inline-flex items-center gap-1 text-xs tabular-nums"
            >
              <Clock3 className="hidden size-3.5 shrink-0 sm:block" />
              {formatDateTime(itemTime, language)}
            </time>
            {distanceLabel ? (
              <span className="text-muted-foreground inline-flex items-center gap-1 text-xs">
                <MapPin className="h-3.5 w-3.5" />
                {distanceLabel}
              </span>
            ) : null}
          </div>
          <div
            data-slot="timeline-item-main-content"
            className="col-span-3 row-start-2 max-w-full min-w-0 sm:col-auto sm:row-auto"
          >
            {showTitle && (
              <h3 className="mt-2 text-[1.0625rem] leading-snug font-semibold break-words sm:mt-1 sm:text-lg">
                <SmartLink
                  data-workspace-open
                  data-action-id="timeline.rail.item.open"
                  data-action-kind="navigation"
                  href={item.href}
                  onClick={() => onItemSelect?.(item)}
                  className="hover:underline"
                >
                  {item.title}
                </SmartLink>
              </h3>
            )}
            {!result?.document?.todo && <TodoLinkedTargets links={item.todoLinks} />}
            {showActor || showSourceLink || item.locationLabel ? (
              <div className="text-muted-foreground mt-1 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                {showActor ? (
                  <span className="font-medium break-words">{item.actorName}</span>
                ) : null}
                {showSourceLink ? (
                  <SmartLink
                    data-action-id="timeline.rail.source.open"
                    data-action-kind="navigation"
                    href={sourceHref}
                    className="hover:text-foreground min-w-0 break-words hover:underline"
                  >
                    {item.sourceName}
                  </SmartLink>
                ) : null}
                {item.locationLabel ? (
                  <details className="min-w-0 text-xs [overflow-wrap:anywhere]">
                    <summary className="cursor-pointer">{t('common.workspace.details')}</summary>
                    <p className="pt-1">{item.locationLabel}</p>
                  </details>
                ) : null}
              </div>
            ) : null}
            {showDescription ? (
              <p className="text-foreground/80 mt-2 line-clamp-2 max-w-[80ch] text-sm leading-relaxed break-words">
                {item.description}
              </p>
            ) : null}
            {(!result || item.type === 'vote' || item.type === 'election') && (
              <div
                data-slot="timeline-item-stats"
                className="mt-3 flex max-w-full min-w-0 flex-wrap items-center gap-x-3 gap-y-1 empty:hidden"
              >
                {item.status ? (
                  <BadgeControl
                    variant="outline"
                    shape="rounded"
                    className="max-w-full break-words whitespace-normal"
                  >
                    {item.status.replace(/[_-]/g, ' ')}
                  </BadgeControl>
                ) : null}
                {item.statsLabel ? (
                  <BadgeControl
                    variant="outline"
                    shape="rounded"
                    className="max-w-full break-words whitespace-normal"
                  >
                    {item.statsLabel}
                  </BadgeControl>
                ) : null}
                {(item.tags ?? []).slice(0, 3).map(tag => (
                  <BadgeControl
                    key={tag}
                    variant="outline"
                    className="text-muted-foreground max-w-full rounded-none border-0 bg-transparent px-0 font-normal break-words whitespace-normal"
                  >
                    #{tag}
                  </BadgeControl>
                ))}
              </div>
            )}
          </div>
        </div>
        <div className="col-start-3 row-start-1 -mr-2 flex items-center">
          <PreviewButton href={item.href} className="text-muted-foreground size-10" />
          <Button variant="ghost" size="icon" className="size-10 shrink-0" asChild>
            <SmartLink
              data-action-id="timeline.rail.item.open"
              data-action-kind="navigation"
              href={item.href}
              data-workspace-open={!showTitle || undefined}
              onClick={() => onItemSelect?.(item)}
              aria-label={item.primaryActionLabel ?? t('features.timeline.cards.viewDetails')}
            >
              <ArrowUpRight className="h-4 w-4" />
            </SmartLink>
          </Button>
        </div>
      </div>
      {result && (
        <div data-timeline-result="" className="mt-2 min-w-0">
          {result.card}
        </div>
      )}
    </article>
  );
}

export function CivicTimelineRail({
  sections,
  activeItemId,
  selectedMapItem,
  isLoading = false,
  onActiveItemChange,
  onItemSelect,
  queryContext,
}: CivicTimelineRailProps) {
  const { t } = useTranslation();
  const previewGestures = usePreviewGestures();
  const now = useMemo(() => Date.now(), []);

  if (queryContext) {
    const entityIds = queryContext.entityIds ?? [];
    const dateBounds = getTimelineDateBounds(queryContext.dateRange ?? 'all', new Date(now));
    // An undefined property prevents Zero from retaining the query context on hover.
    const feedFilters = {
      contentTypes: queryContext.contentTypes,
      ...(dateBounds && { dateBounds }),
      now,
    };
    return (
      <div data-testid="civic-timeline-rail" data-workspace-list {...previewGestures}>
        {selectedMapItem ? (
          <div className="mb-3 pl-4">
            <TimelineArticle
              item={selectedMapItem}
              revealIndex={0}
              activeItemId={selectedMapItem.id}
              onItemSelect={onItemSelect}
            />
          </div>
        ) : null}
        <PolityZeroListView<any, { created_at: number; id: string }, any>
          context={{ entityIds, ...feedFilters }}
          historyKey="home-civic-timeline"
          estimateSize={440}
          getRowKey={row => row.id}
          toStartRow={row => ({ created_at: row.created_at, id: row.id })}
          getPageQuery={({ limit, start, dir, settled }) => ({
            query: queries.common.timelineFeedPage({
              entityIds,
              ...feedFilters,
              limit,
              start,
              dir,
            }) as never,
            options: { ttl: settled ? ('5m' as const) : ('none' as const) },
          })}
          getSingleQuery={({ id, settled }) => ({
            query: queries.common.timelineFeedById({ id, ...feedFilters }) as never,
            options: { ttl: settled ? ('5m' as const) : ('none' as const) },
          })}
          permalinkID={queryContext.permalinkId}
          renderRow={(row, index) => {
            const item = mapTimelineEvent(
              row,
              queryContext.followedEntityIds ?? EMPTY_FOLLOWED_ENTITY_IDS
            );
            return item ? (
              <TimelineArticle
                item={item}
                revealIndex={index}
                activeItemId={activeItemId}
                onActiveItemChange={onActiveItemChange}
                onItemSelect={onItemSelect}
              />
            ) : null;
          }}
          renderSkeleton={index => <Skeleton key={index} className="h-44 w-full" />}
          renderEmpty={() =>
            isLoading ? (
              <TimelineSkeleton />
            ) : (
              <div className="text-muted-foreground flex min-h-64 items-center justify-center rounded-lg border border-dashed px-4 text-center">
                {t('features.timeline.around.empty', {
                  defaultValue: 'When civic activity appears around you, it will show up here.',
                })}
              </div>
            )
          }
          windowScroll
          contentClassName="before:bg-border relative space-y-3 pl-4 before:absolute before:top-2 before:bottom-2 before:left-[3px] before:w-px"
        />
      </div>
    );
  }

  if (isLoading && sections.length === 0) {
    return <TimelineSkeleton />;
  }

  if (sections.length === 0) {
    return (
      <div className="flex min-h-64 items-center justify-center rounded-lg border border-dashed px-4 text-center">
        <div>
          <Sparkles className="text-muted-foreground mx-auto mb-3 h-8 w-8" />
          <h3 className="font-semibold">
            {t('features.timeline.empty.title', { defaultValue: 'No activity yet' })}
          </h3>
          <p className="text-muted-foreground mt-1 max-w-md text-sm">
            {t('features.timeline.around.empty', {
              defaultValue: 'When civic activity appears around you, it will show up here.',
            })}
          </p>
        </div>
      </div>
    );
  }

  let revealItemIndex = 0;

  return (
    <div
      className="space-y-7"
      data-testid="civic-timeline-rail"
      data-workspace-list
      {...previewGestures}
    >
      {sections.map(section => (
        <section key={section.id} aria-labelledby={`timeline-section-${section.id}`}>
          <div className="mb-3 flex items-center gap-2">
            <h2
              id={`timeline-section-${section.id}`}
              className="text-muted-foreground text-sm font-semibold uppercase"
            >
              {t(section.labelKey)}
            </h2>
            <div className="bg-border h-px flex-1" />
          </div>

          <div className="before:bg-border relative space-y-3 pl-4 before:absolute before:top-2 before:bottom-2 before:left-[3px] before:w-px">
            {section.items.map(item => {
              const revealIndex = revealItemIndex++;
              return (
                <TimelineArticle
                  key={item.id}
                  item={item}
                  revealIndex={revealIndex}
                  activeItemId={activeItemId}
                  onActiveItemChange={onActiveItemChange}
                  onItemSelect={onItemSelect}
                />
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
