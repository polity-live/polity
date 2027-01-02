import { featureThemeClassName } from '@/features/shared/theme';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/features/shared/ui/ui/tooltip';
import { compactTime } from '@/features/shared/ui/calendar/compactTime';
import {
  CalendarMonthGrid,
  monthDateClassName,
  isSameDay,
} from '@/features/shared/ui/calendar/CalendarMonthGrid';
import { cn } from '@/features/shared/utils/utils';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import type { CalendarEvent } from '@/features/events/hooks/useCalendarView';
import { Calendar as CalendarIcon, CalendarX, MapPin, MessagesSquare } from 'lucide-react';
import {
  getCompactCalendarEventClassName,
  getCompactCalendarEventMetaClassName,
} from './compactCalendarEventStyles';

interface SharedMonthViewProps {
  selectedDate: Date;
  onDateSelect: (date: Date) => void;
  events: CalendarEvent[];
  onEventSelect: (event: CalendarEvent) => void;
}

export function SharedMonthView({
  selectedDate,
  onDateSelect,
  events,
  onEventSelect,
}: SharedMonthViewProps) {
  const { language, t } = useTranslation();
  const cancelledLabel = t('features.events.detail.status.cancelled');
  const timeFormatter = new Intl.DateTimeFormat(language === 'de' ? 'de-DE' : 'en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const getEventsForDate = (date: Date) =>
    events
      .filter((e: any) => isSameDay(e.start_date, date))
      .sort((a, b) => new Date(a.start_date).getTime() - new Date(b.start_date).getTime());

  return (
    <CalendarMonthGrid
      selectedDate={selectedDate}
      renderDate={(day, isCurrentDay, isSelected) => (
        <div className="mb-1 flex justify-center sm:justify-end">
          <button
            data-action-id="events.month.select-date"
            type="button"
            aria-label={day.toLocaleDateString(language)}
            aria-pressed={isSelected}
            aria-current={isCurrentDay ? 'date' : undefined}
            onClick={() => onDateSelect(day)}
            className={cn('hover:bg-accent', monthDateClassName(isCurrentDay, isSelected))}
          >
            {day.getDate()}
          </button>
        </div>
      )}
      renderEntries={day =>
        getEventsForDate(day).map((event: any) => (
          <Tooltip key={event.id}>
            <TooltipTrigger asChild>
              <button
                data-action-id="events.month.select-event"
                type="button"
                data-tutorial-anchor={event.tutorial_run_id ? 'tutorial-first-event' : undefined}
                className={cn(
                  'block min-h-6 w-full min-w-0 overflow-hidden text-left',
                  featureThemeClassName('eventSharedMonthThemedText'),
                  getCompactCalendarEventClassName(event)
                )}
                onClick={() => onEventSelect(event)}
              >
                <p className="flex items-center gap-1 truncate font-medium">
                  {event.status === 'cancelled' ? (
                    <CalendarX className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                  ) : event.isMeeting ? (
                    <MessagesSquare aria-hidden className="hidden size-3 shrink-0 sm:block" />
                  ) : (
                    <CalendarIcon aria-hidden className="hidden size-3 shrink-0 sm:block" />
                  )}
                  <span className={cn('truncate', event.status === 'cancelled' && 'line-through')}>
                    {event.title}
                  </span>
                  {event.status === 'cancelled' && (
                    <span className="sr-only">{cancelledLabel}</span>
                  )}
                </p>
                <p
                  className={cn(
                    'whitespace-nowrap tabular-nums',
                    getCompactCalendarEventMetaClassName(event)
                  )}
                >
                  <span className="sm:hidden">{compactTime.format(event.start_date)}</span>
                  <span className="hidden sm:inline">{timeFormatter.format(event.start_date)}</span>
                </p>
                {event.location && (
                  <p
                    className={cn(
                      'sr-only items-center gap-0.5 truncate sm:not-sr-only sm:flex',
                      getCompactCalendarEventMetaClassName(event)
                    )}
                  >
                    <MapPin className="h-2 w-2 shrink-0" />
                    <span className="min-w-0 truncate">{event.location}</span>
                  </p>
                )}
              </button>
            </TooltipTrigger>
            <TooltipContent>
              {[event.title, timeFormatter.format(event.start_date), event.location]
                .filter(Boolean)
                .join(' · ')}
            </TooltipContent>
          </Tooltip>
        ))
      }
    />
  );
}
