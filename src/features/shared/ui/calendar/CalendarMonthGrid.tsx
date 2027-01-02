import type { ReactNode } from 'react';
import { Card, CardContent } from '@/features/shared/ui/ui/card';
import { cn } from '@/features/shared/utils/utils';
import { useTranslation } from '@/features/shared/hooks/use-translation';

export function isSameDay(d1: Date | string | number, d2: Date): boolean {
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

interface CalendarMonthGridProps {
  selectedDate: Date;
  renderDate: (day: Date, isCurrentDay: boolean, isSelected: boolean) => ReactNode;
  renderEntries: (day: Date) => ReactNode;
}

export const monthDateClassName = (isCurrentDay: boolean, isSelected: boolean) =>
  cn(
    'inline-flex size-8 items-center justify-center rounded-lg text-sm font-semibold tabular-nums',
    isCurrentDay && 'bg-primary text-primary-foreground',
    isSelected && !isCurrentDay && 'bg-accent-foreground/10 font-bold'
  );

export function CalendarMonthGrid({
  selectedDate,
  renderDate,
  renderEntries,
}: CalendarMonthGridProps) {
  const { language } = useTranslation();
  const weeks = getMonthGrid(selectedDate);
  const today = new Date();
  const weekdayLabels = language === 'de' ? WEEKDAY_LABELS_DE : WEEKDAY_LABELS_EN;
  return (
    <Card surface="canvas">
      <CardContent data-slot="calendar-month" className="p-0">
        {/* Weekday headers */}
        <div className="grid grid-cols-7 gap-px border-b pb-2">
          {weekdayLabels.map(label => (
            <div key={label} className="text-muted-foreground text-center text-xs font-medium">
              {label}
            </div>
          ))}
        </div>

        {/* Week rows */}
        <div className="grid grid-cols-7 gap-px overflow-hidden rounded-b-lg border-l">
          {weeks.map((week, weekIndex: number) =>
            week.map((day, dayIndex: number) => {
              if (!day) {
                return (
                  <div
                    key={`${weekIndex}-${dayIndex}`}
                    className="bg-muted/30 min-h-20 sm:min-h-[110px]"
                  />
                );
              }

              const isCurrentDay = isSameDay(day, today);
              const isSelected = isSameDay(day, selectedDate);

              return (
                <div
                  key={`${weekIndex}-${dayIndex}`}
                  className={cn(
                    'relative min-h-20 min-w-0 border-r border-b px-px py-1 transition-colors sm:min-h-[110px] sm:px-1',
                    isSelected && 'bg-accent/50'
                  )}
                >
                  {renderDate(day, isCurrentDay, isSelected)}
                  <div className="scrollbar-hide relative z-10 max-h-24 min-w-0 space-y-1 overflow-x-hidden overflow-y-auto">
                    {renderEntries(day)}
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
