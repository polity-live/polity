import { featureThemeClassName } from '@/features/shared/theme';
import { translate as translateText } from '@/features/shared/hooks/use-translation';
import { compactTime } from '@/features/shared/ui/calendar/compactTime';
import { CalendarWeekGrid } from '@/features/shared/ui/calendar/CalendarWeekGrid';
import { cn } from '@/features/shared/utils/utils';
import { MapPin, Video } from 'lucide-react';
import type { MeetingInstance } from '../hooks/useMeetPage';
import {
  buildDayTimeLayout,
  getWeekViewBlockStyle,
  isSameWeekGridDay,
  WeekViewBlockButton,
  WeekViewDayHeaderButton,
  WEEK_VIEW_HOUR_HEIGHT,
  WEEK_VIEW_SLOT_HEIGHT,
} from '@/features/shared/ui/calendar';

interface MeetingWeekViewViewProps {
  selectedDate: Date;
  onDateSelect: (date: Date) => void;
  getInstancesForDate: (date: Date) => MeetingInstance[];
  onSelectInstance?: (instance: MeetingInstance) => void;
  containerRef: React.RefObject<HTMLDivElement | null>;
  weekDays: Date[];
  halfHourMarkers: number[];
  hourMarkers: number[];
  locale: string;
}

function getCompactCardClassName(instance: MeetingInstance): string {
  const isFull = instance.bookingCount >= instance.maxBookings;

  if (instance.isBookedByMe) {
    return featureThemeClassName('meetMeetingCalendarViewsSuccessBorder');
  }

  if (instance.isBookable && !isFull) {
    return featureThemeClassName('meetMeetingCalendarViewsInfoBorder');
  }

  return '';
}

const MEETING_WEEK_TOTAL_DAY_HEIGHT = WEEK_VIEW_HOUR_HEIGHT * 24;

function getMeetingLocationLabel(instance: MeetingInstance): string | null {
  return instance.locationName || ((instance.locationUrl ?? instance.streamUrl) ? 'Online' : null);
}

function formatMeetingTimeRange(
  startTimestamp: number,
  endTimestamp: number | null | undefined,
  locale: string
): string {
  const start = new Date(startTimestamp).toLocaleTimeString(locale, {
    hour: '2-digit',
    minute: '2-digit',
  });
  const end =
    endTimestamp != null
      ? new Date(endTimestamp).toLocaleTimeString(locale, {
          hour: '2-digit',
          minute: '2-digit',
        })
      : null;

  return end ? `${start} - ${end}` : start;
}

export function MeetingWeekViewView({
  selectedDate,
  onDateSelect,
  getInstancesForDate,
  onSelectInstance,
  containerRef,
  weekDays,
  halfHourMarkers,
  hourMarkers,
  locale,
}: MeetingWeekViewViewProps) {
  return (
    <CalendarWeekGrid
      containerRef={containerRef}
      locale={locale}
      selectedDate={selectedDate}
      hourMarkers={hourMarkers}
      headers={weekDays.map(day => {
        const isToday = isSameWeekGridDay(day, new Date());
        const isSelected = isSameWeekGridDay(day, selectedDate);

        return (
          <WeekViewDayHeaderButton
            data-action-id="meet.week.day-header.select"
            key={day.toISOString()}
            date={day}
            locale={locale}
            isSelected={isSelected}
            isToday={isToday}
            onDateSelect={onDateSelect}
          />
        );
      })}
    >
      {weekDays.map(day => {
        const isToday = isSameWeekGridDay(day, new Date());
        const isSelected = isSameWeekGridDay(day, selectedDate);
        const dayInstances = getInstancesForDate(day);
        const dayLayouts = buildDayTimeLayout(
          dayInstances,
          instance => instance.startDate,
          instance => instance.endDate
        );

        return (
          <div
            key={`${day.toISOString()}-column`}
            data-selected-day={isSelected || undefined}
            className={cn(
              'relative border-l',
              isToday && 'bg-primary/[0.04]',
              isSelected && 'bg-accent/10'
            )}
            style={{ height: `${MEETING_WEEK_TOTAL_DAY_HEIGHT}px` }}
          >
            <button
              type="button"
              data-action-id="meet.week.day-column.select"
              aria-label={translateText('common.accessibility.selectNamed', {
                name: day.toLocaleDateString(locale, { dateStyle: 'full' }),
              })}
              aria-pressed={isSelected}
              className="absolute inset-0 z-0 h-full w-full cursor-pointer"
              onClick={() => onDateSelect(day)}
            />
            {hourMarkers.map(hour => (
              <div
                key={`meeting-hour-line-${day.toISOString()}-${hour}`}
                className="border-border/70 pointer-events-none absolute inset-x-0 border-t"
                style={{ top: `${hour * WEEK_VIEW_HOUR_HEIGHT}px` }}
              />
            ))}
            {halfHourMarkers.map(offset => (
              <div
                key={`meeting-half-line-${day.toISOString()}-${offset}`}
                className="border-border/40 pointer-events-none absolute inset-x-0 border-t border-dashed"
                style={{ top: `${offset}px` }}
              />
            ))}

            {dayLayouts.map(layout => {
              const instance = layout.item;
              const isPast = instance.endDate < Date.now();
              const locationLabel = getMeetingLocationLabel(instance);
              const showLocation = layout.height >= WEEK_VIEW_SLOT_HEIGHT * 2;

              return (
                <WeekViewBlockButton
                  data-action-id="meet.week.instance.select"
                  key={instance.id}
                  tone="card"
                  tooltip={[
                    instance.title,
                    formatMeetingTimeRange(instance.startDate, instance.endDate, locale),
                    locationLabel,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  className={cn(
                    getCompactCardClassName(instance),
                    isPast && 'opacity-70',
                    showLocation && 'flex flex-col items-stretch justify-start gap-0.5'
                  )}
                  style={getWeekViewBlockStyle({
                    column: layout.column,
                    columnCount: layout.columnCount,
                    top: layout.top,
                    height: layout.height,
                  })}
                  onClick={event => {
                    event.stopPropagation();
                    onSelectInstance?.(instance);
                  }}
                >
                  <span className="block truncate font-medium">{instance.title}</span>
                  <span className="text-muted-foreground block truncate tabular-nums">
                    <span className="hidden lg:inline">
                      {formatMeetingTimeRange(instance.startDate, instance.endDate, locale)}
                    </span>
                    <span className="lg:hidden">
                      {compactTime.format(instance.startDate)}
                      {instance.endDate != null && '–' + compactTime.format(instance.endDate)}
                    </span>
                  </span>
                  {showLocation && locationLabel && (
                    <span className="text-muted-foreground mt-0.5 flex items-center gap-1 truncate">
                      {instance.locationName ? (
                        <MapPin className="h-3 w-3 shrink-0" />
                      ) : (
                        <Video className="h-3 w-3 shrink-0" />
                      )}
                      <span className="truncate">{locationLabel}</span>
                    </span>
                  )}
                </WeekViewBlockButton>
              );
            })}
          </div>
        );
      })}
    </CalendarWeekGrid>
  );
}
