import { useEffect, type ReactNode, type RefObject } from 'react';
import { featureThemeClassName } from '@/features/shared/theme';
import { revealSelectedItem } from '@/features/shared/ui/navigation/revealSelectedItem';
import { Card, CardContent } from '@/features/shared/ui/ui/card';
import { cn } from '@/features/shared/utils/utils';
import { WEEK_VIEW_HOUR_HEIGHT } from './weekViewGrid';

interface CalendarWeekGridProps {
  containerRef: RefObject<HTMLDivElement | null>;
  locale: string;
  selectedDate: Date;
  hourMarkers: readonly number[];
  headers: ReactNode;
  children: ReactNode;
}
function formatHourLabel(hour: number, locale: string): string {
  const date = new Date();
  date.setHours(hour, 0, 0, 0);

  return date.toLocaleTimeString(locale, {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function CalendarWeekGrid({
  containerRef,
  locale,
  selectedDate,
  hourMarkers,
  headers,
  children,
}: CalendarWeekGridProps) {
  const selectedTimestamp = selectedDate.getTime();
  useEffect(() => {
    const active = containerRef.current?.querySelector<HTMLElement>('button[aria-pressed="true"]');
    return revealSelectedItem(active ?? null);
  }, [containerRef, selectedTimestamp]);

  return (
    <Card surface="canvas">
      <CardContent className="p-0">
        <div
          ref={containerRef}
          data-horizontal-rail
          data-slot="calendar-week"
          className="h-[var(--calendar-list-height,clamp(18rem,68dvh,60rem))] scroll-pl-12 overflow-auto rounded-lg border select-none md:scroll-pl-[4.5rem]"
          style={{ touchAction: 'pan-x pan-y pinch-zoom' }}
          data-swipe-lock
        >
          <div className="grid min-w-[47.625rem] grid-cols-[3rem_repeat(7,minmax(0,1fr))] md:min-w-[60.5rem] md:grid-cols-[4.5rem_repeat(7,minmax(0,1fr))]">
            <div className="bg-background/95 sticky top-0 left-0 z-40 border-r border-b backdrop-blur" />

            {headers}
            <div className="bg-background/95 sticky left-0 z-[25] border-r backdrop-blur">
              <div className="relative" style={{ height: `${WEEK_VIEW_HOUR_HEIGHT * 24}px` }}>
                {hourMarkers.map(hour => {
                  return (
                    <div
                      key={`time-${hour}`}
                      className="border-border/80 absolute inset-x-0 border-t"
                      style={{ top: `${hour * WEEK_VIEW_HOUR_HEIGHT}px` }}
                    >
                      {hour < 24 && (
                        <span
                          className={cn(
                            featureThemeClassName('eventSharedWeekViewNeutralText'),
                            'right-0 flex w-full translate-y-0 justify-center pt-0.5 tabular-nums lg:right-2 lg:block lg:w-auto'
                          )}
                        >
                          <span className="hidden lg:inline">{formatHourLabel(hour, locale)}</span>
                          <span className="lg:hidden">{String(hour).padStart(2, '0')}:00</span>
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {children}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
