import { featureThemeClassName } from '@/features/shared/theme';
import { Card, CardContent } from '@/features/shared/ui/ui/card';
import { cn } from '@/features/shared/utils/utils';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import type { CalendarEvent } from '@/features/events/hooks/useCalendarView';
import { Calendar as CalendarIcon, CalendarX, MapPin } from 'lucide-react';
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

function isSameDay(d1: Date | string | number, d2: Date): boolean {
  const date1 = new Date(d1);
  return (
    date1.getFullYear() === d2.getFullYear() &&
    date1.getMonth() === d2.getMonth() &&
    date1.getDate() === d2.getDate()
  );
}

function getMonthGrid(selectedDate: Date): (Date | null)[][] {
  const year = selectedDate.getFullYear();
  const month = selectedDate.getMonth();
  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);

  const startDayOfWeek = firstDay.getDay(); // 0=Sun
  const totalDays = lastDay.getDate();

  const weeks: (Date | null)[][] = [];
  let currentWeek: (Date | null)[] = [];

  // Fill leading nulls
  for (let i = 0; i < startDayOfWeek; i++) {
    currentWeek.push(null);
  }

  for (let day = 1; day <= totalDays; day++) {
    currentWeek.push(new Date(year, month, day));
    if (currentWeek.length === 7) {
      weeks.push(currentWeek);
      currentWeek = [];
    }
  }

  // Fill trailing nulls
  if (currentWeek.length > 0) {
    while (currentWeek.length < 7) {
      currentWeek.push(null);
    }
    weeks.push(currentWeek);
  }

  return weeks;
}

const WEEKDAY_LABELS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAY_LABELS_DE = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

export function SharedMonthView({
  selectedDate,
  onDateSelect,
  events,
  onEventSelect,
}: SharedMonthViewProps) {
  const { language, t } = useTranslation();
  const cancelledLabel = t('features.events.detail.status.cancelled');
  const weeks = getMonthGrid(selectedDate);
  const today = new Date();
  const weekdayLabels = language === 'de' ? WEEKDAY_LABELS_DE : WEEKDAY_LABELS_EN;
  const timeFormatter = new Intl.DateTimeFormat(language === 'de' ? 'de-DE' : 'en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const getEventsForDate = (date: Date) =>
    events
      .filter((e: any) => isSameDay(e.start_date, date))
      .sort((a, b) => new Date(a.start_date).getTime() - new Date(b.start_date).getTime());

  return (
    <Card>
      <CardContent className="pt-4">
        {/* Weekday headers */}
        <div className="grid grid-cols-7 gap-px border-b pb-2">
          {weekdayLabels.map((label: any) => (
            <div key={label} className="text-muted-foreground text-center text-xs font-medium">
              {label}
            </div>
          ))}
        </div>

        {/* Week rows */}
        <div className="grid grid-cols-7 gap-px">
          {weeks.map((week: any, weekIndex: number) =>
            week.map((day: any, dayIndex: number) => {
              if (!day) {
                return (
                  <div key={`${weekIndex}-${dayIndex}`} className="bg-muted/30 min-h-[120px]" />
                );
              }

              const dayEvents = getEventsForDate(day);
              const isCurrentDay = isSameDay(day, today);
              const isSelected = isSameDay(day, selectedDate);

              return (
                <div
                  key={`${weekIndex}-${dayIndex}`}
                  className={cn(
                    'min-h-[120px] min-w-0 border-r border-b p-1 transition-colors',
                    isSelected && 'bg-accent/50'
                  )}
                >
                  <div className="mb-1 flex justify-end">
                    <button
                      data-action-id="events.month.select-date"
                      type="button"
                      aria-label={day.toLocaleDateString(language)}
                      aria-pressed={isSelected}
                      aria-current={isCurrentDay ? 'date' : undefined}
                      onClick={() => onDateSelect(day)}
                      className={cn(
                        'hover:bg-accent inline-flex h-6 w-6 items-center justify-center rounded-md text-xs font-medium',
                        isCurrentDay && 'bg-primary text-primary-foreground',
                        isSelected && !isCurrentDay && 'bg-accent-foreground/10 font-bold'
                      )}
                    >
                      {day.getDate()}
                    </button>
                  </div>
                  <div className="max-h-[90px] min-w-0 space-y-0.5 overflow-x-hidden overflow-y-auto">
                    {dayEvents.map((event: any) => (
                      <button
                        data-action-id="events.month.select-event"
                        type="button"
                        key={event.id}
                        data-tutorial-anchor={
                          event.tutorial_run_id ? 'tutorial-first-event' : undefined
                        }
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
                          ) : (
                            !event.isMeeting && <CalendarIcon className="h-2.5 w-2.5 shrink-0" />
                          )}
                          <span
                            className={cn(
                              'truncate',
                              event.status === 'cancelled' && 'line-through'
                            )}
                          >
                            {event.status !== 'cancelled' && event.isMeeting && '📅 '}
                            {event.title}
                          </span>
                          {event.status === 'cancelled' && (
                            <span className="sr-only">{cancelledLabel}</span>
                          )}
                        </p>
                        <p className={getCompactCalendarEventMetaClassName(event)}>
                          {timeFormatter.format(event.start_date)}
                        </p>
                        {event.location && (
                          <p
                            className={cn(
                              'flex items-center gap-0.5 truncate',
                              getCompactCalendarEventMetaClassName(event)
                            )}
                          >
                            <MapPin className="h-2 w-2 shrink-0" />
                            {event.location}
                          </p>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </CardContent>
    </Card>
  );
}
