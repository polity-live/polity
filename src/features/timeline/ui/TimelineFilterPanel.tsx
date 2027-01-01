'use client';

import type { ComponentProps } from 'react';
import { FormControlLabel, FormControlCheckbox } from '@/features/shared/ui/form';
import { X, RotateCcw } from 'lucide-react';
import {
  useTranslation,
  translate as translateText,
} from '@/features/shared/hooks/use-translation';
import { cn } from '@/features/shared/utils/utils';
import { Button } from '@/features/shared/ui/ui/button';
import { FilterButton } from '@/features/shared/ui/filter-controls';
import { Separator } from '@/features/shared/ui/ui/separator';
import { ScrollableSheetContent } from '@/features/shared/ui/dialog';
import { Sheet, SheetDescription, SheetHeader, SheetTitle } from '@/features/shared/ui/ui/sheet';
import { ContentType, CONTENT_TYPE_CONFIG } from '../constants/content-type-config';
import { DateRangeFilter, EngagementFilter, ALL_CONTENT_TYPES } from '../hooks/useTimelineFilters';

export type TimelineRadiusFilter = 'all' | 10 | 25 | 50 | 100 | 250;

export interface TimelineFilterPanelProps {
  /** Whether the panel is open */
  open: boolean;
  /** Callback to close the panel */
  onClose: () => void;
  onCloseAutoFocus?: ComponentProps<typeof ScrollableSheetContent>['onCloseAutoFocus'];
  /** Selected content types */
  contentTypes: ContentType[];
  /** Callback when content type selection changes */
  onContentTypesChange: (types: ContentType[]) => void;
  /** Toggle a single content type */
  onContentTypeToggle: (type: ContentType) => void;
  /** Selected date range */
  dateRange: DateRangeFilter;
  /** Callback when date range changes */
  onDateRangeChange: (range: DateRangeFilter) => void;
  /** Selected topics */
  topics: string[];
  /** Available topics to choose from */
  availableTopics?: string[];
  /** Callback when topic is toggled */
  onTopicToggle: (topic: string) => void;
  /** Selected engagement filter */
  engagement: EngagementFilter;
  /** Callback when engagement changes */
  onEngagementChange: (engagement: EngagementFilter) => void;
  /** Callback to reset all filters */
  onResetFilters: () => void;
  /** Whether filters are active */
  hasActiveFilters: boolean;
  /** Optional narrowed list of content types for a specific surface */
  contentTypeOptions?: ContentType[];
  /** Optional geographic radius filter */
  radiusKm?: TimelineRadiusFilter;
  /** Callback when radius changes */
  onRadiusChange?: (radius: TimelineRadiusFilter) => void;
  hasRadiusLocation?: boolean;
  /** Whether to show engagement controls */
  showEngagement?: boolean;
}

/**
 * Date range options
 */
const DATE_RANGE_OPTIONS: { value: DateRangeFilter; labelKey: string }[] = [
  { value: 'all', labelKey: 'features.timeline.period.all' },
  { value: 'today', labelKey: 'features.timeline.period.day' },
  { value: 'week', labelKey: 'features.timeline.period.week' },
  { value: 'month', labelKey: 'features.timeline.period.month' },
  { value: 'year', labelKey: 'features.timeline.period.year' },
];

/**
 * Engagement options
 */
const ENGAGEMENT_OPTIONS: { value: EngagementFilter; labelKey: string }[] = [
  { value: 'all', labelKey: 'features.timeline.filters.allActivity' },
  { value: 'popular', labelKey: 'features.timeline.filters.popular' },
  { value: 'rising', labelKey: 'features.timeline.filters.rising' },
  { value: 'discussed', labelKey: 'features.timeline.filters.discussed' },
];

const RADIUS_OPTIONS: { value: TimelineRadiusFilter; labelKey: string; label: string }[] = [
  {
    value: 'all',
    labelKey: 'features.timeline.around.radius.all',
    get label() {
      return translateText('generated.inline.0536_all_areas_7d89e864');
    },
  },
  {
    value: 10,
    labelKey: 'features.timeline.around.radius.km10',
    get label() {
      return translateText('generated.inline.0537_10_km_61864f46');
    },
  },
  {
    value: 25,
    labelKey: 'features.timeline.around.radius.km25',
    get label() {
      return translateText('generated.inline.0538_25_km_29507870');
    },
  },
  {
    value: 50,
    labelKey: 'features.timeline.around.radius.km50',
    get label() {
      return translateText('generated.inline.0539_50_km_3fba1857');
    },
  },
  {
    value: 100,
    labelKey: 'features.timeline.around.radius.km100',
    get label() {
      return translateText('generated.inline.0540_100_km_bdb17001');
    },
  },
  {
    value: 250,
    labelKey: 'features.timeline.around.radius.km250',
    get label() {
      return translateText('generated.inline.0541_250_km_b8a0533e');
    },
  },
];

/**
 * TimelineFilterPanel - Sidebar/sheet for timeline filters
 *
 * Features:
 * - Content type checkboxes with icons
 * - Date range filter buttons
 * - Topic pills (multi-select)
 * - Engagement level filter
 * - Clear all filters button
 */
export function TimelineFilterPanel({
  open,
  onClose,
  onCloseAutoFocus,
  contentTypes,
  onContentTypesChange,
  onContentTypeToggle,
  dateRange,
  onDateRangeChange,
  topics,
  availableTopics = [],
  onTopicToggle,
  engagement,
  onEngagementChange,
  onResetFilters,
  hasActiveFilters,
  contentTypeOptions = ALL_CONTENT_TYPES,
  radiusKm,
  onRadiusChange,
  hasRadiusLocation = true,
  showEngagement = true,
}: TimelineFilterPanelProps) {
  const { t } = useTranslation();

  const handleSelectAllContentTypes = () => {
    onContentTypesChange([...contentTypeOptions]);
  };

  const handleDeselectAllContentTypes = () => {
    onContentTypesChange([]);
  };

  return (
    <Sheet open={open} onOpenChange={isOpen => !isOpen && onClose()}>
      <ScrollableSheetContent
        className="w-[320px] sm:w-[400px]"
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <SheetHeader>
          <SheetTitle className="flex items-center justify-between">
            {t('features.timeline.filters.title', { defaultValue: 'Filters' })}
            {hasActiveFilters && (
              <Button
                data-action-id="timeline.filters.reset"
                data-action-kind="interaction"
                variant="ghost"
                size="sm"
                onClick={onResetFilters}
                className="h-8 text-xs"
              >
                <RotateCcw className="mr-1 h-3 w-3" />
                {t('features.timeline.filters.clearAll', { defaultValue: 'Clear all' })}
              </Button>
            )}
          </SheetTitle>
          <SheetDescription>
            {t('features.timeline.filters.description', {
              defaultValue: 'Customize what content appears in your timeline',
            })}
          </SheetDescription>
        </SheetHeader>

        <div className="mt-6 space-y-6">
          {/* Content Types */}
          <div>
            <div className="mb-3 flex items-center justify-between">
              <h4 className="text-sm font-medium">
                {t('features.timeline.filters.contentTypes', { defaultValue: 'Content Types' })}
              </h4>
              <div className="flex gap-2">
                <Button
                  data-action-id="timeline.filters.content.select-all"
                  data-action-kind="selection"
                  variant="ghost"
                  size="sm"
                  onClick={handleSelectAllContentTypes}
                  className="h-6 px-2 text-xs"
                >
                  {t('features.timeline.filters.all', { defaultValue: 'All' })}
                </Button>
                <Button
                  data-action-id="timeline.filters.content.select-none"
                  data-action-kind="selection"
                  variant="ghost"
                  size="sm"
                  onClick={handleDeselectAllContentTypes}
                  className="h-6 px-2 text-xs"
                >
                  {t('features.timeline.filters.none', { defaultValue: 'None' })}
                </Button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {contentTypeOptions.map(type => {
                const config = CONTENT_TYPE_CONFIG[type];
                const Icon = config.icon;
                const isSelected = contentTypes.includes(type);

                return (
                  <div
                    key={type}
                    className={cn(
                      'flex items-center gap-2 rounded-md border p-2 transition-colors',
                      isSelected
                        ? 'border-primary/50 bg-primary/5'
                        : 'bg-muted/50 border-transparent'
                    )}
                  >
                    <FormControlCheckbox
                      data-action-id="timeline.filters.content.toggle"
                      data-action-kind="selection"
                      id={`filter-${type}`}
                      checked={isSelected}
                      onCheckedChange={() => onContentTypeToggle(type)}
                    />
                    <FormControlLabel
                      htmlFor={`filter-${type}`}
                      className="flex cursor-pointer items-center gap-1.5 text-sm"
                    >
                      <Icon className={cn('h-4 w-4', config.accentColor)} />
                      {t(config.labelKey)}
                    </FormControlLabel>
                  </div>
                );
              })}
            </div>
          </div>

          <Separator />

          {/* Radius */}
          {radiusKm !== undefined && onRadiusChange && (
            <>
              <div>
                <h4 className="mb-3 text-sm font-medium">
                  {t('features.timeline.around.radius.title', { defaultValue: 'Radius' })}
                </h4>
                {hasRadiusLocation ? (
                  <div className="flex flex-wrap gap-2">
                    {RADIUS_OPTIONS.map(option => (
                      <FilterButton
                        data-action-id="timeline.filters.radius.select"
                        data-action-kind="selection"
                        key={option.value}
                        active={radiusKm === option.value}
                        onClick={() => onRadiusChange(option.value)}
                        className="h-8"
                      >
                        {t(option.labelKey, { defaultValue: option.label })}
                      </FilterButton>
                    ))}
                  </div>
                ) : (
                  <p className="text-muted-foreground text-sm">
                    {t('features.timeline.around.radius.profileLocationRequired')}
                  </p>
                )}
              </div>

              <Separator />
            </>
          )}

          {/* Date Range */}
          <div>
            <h4 className="mb-3 text-sm font-medium">
              {t('features.timeline.filters.dateRange', { defaultValue: 'Date Range' })}
            </h4>
            <div className="flex flex-wrap gap-2">
              {DATE_RANGE_OPTIONS.map(option => (
                <FilterButton
                  data-action-id="timeline.filters.date-range.select"
                  data-action-kind="selection"
                  key={option.value}
                  active={dateRange === option.value}
                  onClick={() => onDateRangeChange(option.value)}
                  className="h-8"
                >
                  {t(option.labelKey)}
                </FilterButton>
              ))}
            </div>
          </div>

          {/* Engagement Level */}
          {showEngagement && (
            <>
              <Separator />

              <div>
                <h4 className="mb-3 text-sm font-medium">
                  {t('features.timeline.filters.engagement', { defaultValue: 'Engagement' })}
                </h4>
                <div className="flex flex-wrap gap-2">
                  {ENGAGEMENT_OPTIONS.map(option => (
                    <FilterButton
                      data-action-id="timeline.filters.engagement.select"
                      data-action-kind="selection"
                      key={option.value}
                      active={engagement === option.value}
                      onClick={() => onEngagementChange(option.value)}
                      className="h-8"
                    >
                      {t(option.labelKey, { defaultValue: option.value })}
                    </FilterButton>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* Topics */}
          {availableTopics.length > 0 && (
            <>
              <Separator />
              <div>
                <h4 className="mb-3 text-sm font-medium">
                  {t('features.timeline.filters.topics', { defaultValue: 'Topics' })}
                </h4>
                <div className="flex flex-wrap gap-2">
                  {availableTopics.map(topic => {
                    const isSelected = topics.includes(topic);
                    return (
                      <FilterButton
                        data-action-id="timeline.filters.topic.toggle"
                        data-action-kind="selection"
                        key={topic}
                        active={isSelected}
                        onClick={() => onTopicToggle(topic)}
                      >
                        {topic}
                        {isSelected && <X className="ml-1 h-3 w-3" />}
                      </FilterButton>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer with apply/close */}
        <div className="mt-8 flex justify-end gap-2">
          <Button
            data-action-id="timeline.filters.close"
            data-action-kind="interaction"
            variant="outline"
            onClick={onClose}
          >
            {t('common.actions.close', { defaultValue: 'Close' })}
          </Button>
        </div>
      </ScrollableSheetContent>
    </Sheet>
  );
}

export default TimelineFilterPanel;
