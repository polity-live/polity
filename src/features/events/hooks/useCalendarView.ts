import { useState, useCallback, useMemo } from 'react';
import { addMonths, addWeeks } from 'date-fns';
import type { CalendarEvent } from '@/features/calendar/types/calendar.types';
import { useLanguageStore } from '@/features/shared/global-state/language.store';

export type { CalendarEvent } from '@/features/calendar/types/calendar.types';

export type CalendarViewMode = 'list' | 'compact' | 'week' | 'month';

export interface VisibleRange {
  start: Date;
  end: Date;
}

function startOfWeek(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  d.setDate(d.getDate() - day);
  d.setHours(0, 0, 0, 0);
  return d;
}

function endOfWeek(date: Date): Date {
  const d = startOfWeek(date);
  d.setDate(d.getDate() + 6);
  d.setHours(23, 59, 59, 999);
  return d;
}

function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function endOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0, 23, 59, 59, 999);
}

function getVisibleRange(viewMode: CalendarViewMode, selectedDate: Date): VisibleRange {
  if (viewMode === 'week') {
    return { start: startOfWeek(selectedDate), end: endOfWeek(selectedDate) };
  }
  if (viewMode === 'month') {
    return { start: startOfMonth(selectedDate), end: endOfMonth(selectedDate) };
  }
  // list: show the entire month for grouping
  return { start: startOfMonth(selectedDate), end: endOfMonth(selectedDate) };
}

function isDateInRange(date: Date | string | number, start: Date, end: Date): boolean {
  const d = new Date(date);
  return d >= start && d <= end;
}

function isSameDay(date1: Date | string | number, date2: Date): boolean {
  const d1 = new Date(date1);
  return (
    d1.getFullYear() === date2.getFullYear() &&
    d1.getMonth() === date2.getMonth() &&
    d1.getDate() === date2.getDate()
  );
}

export function useCalendarView(initialView: CalendarViewMode = 'list') {
  const locale = useLanguageStore(state => (state.language === 'de' ? 'de-DE' : 'en-US'));
  const [viewMode, setViewMode] = useState<CalendarViewMode>(initialView);
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());

  const visibleRange = useMemo(
    () => getVisibleRange(viewMode, selectedDate),
    [viewMode, selectedDate]
  );

  const goToPrevious = useCallback(() => {
    setSelectedDate(date => (viewMode === 'week' ? addWeeks(date, -1) : addMonths(date, -1)));
  }, [viewMode]);

  const goToNext = useCallback(() => {
    setSelectedDate(date => (viewMode === 'week' ? addWeeks(date, 1) : addMonths(date, 1)));
  }, [viewMode]);

  const goToToday = useCallback(() => {
    setSelectedDate(new Date());
  }, []);

  const filterEventsForRange = useCallback(
    (events: CalendarEvent[]): CalendarEvent[] => {
      return events.filter(e => isDateInRange(e.start_date, visibleRange.start, visibleRange.end));
    },
    [visibleRange]
  );

  const getEventsForDate = useCallback((events: CalendarEvent[], date: Date): CalendarEvent[] => {
    return events.filter(e => isSameDay(e.start_date, date));
  }, []);

  const currentViewTitle = useMemo(() => {
    if (viewMode === 'week') {
      const start = startOfWeek(selectedDate);
      const end = endOfWeek(selectedDate);
      return `${start.toLocaleDateString(locale, { month: 'short', day: 'numeric' })} – ${end.toLocaleDateString(locale, { month: 'short', day: 'numeric', year: 'numeric' })}`;
    }
    return selectedDate.toLocaleDateString(locale, { month: 'long', year: 'numeric' });
  }, [locale, viewMode, selectedDate]);

  return {
    viewMode,
    setViewMode,
    selectedDate,
    setSelectedDate,
    visibleRange,
    currentViewTitle,
    goToPrevious,
    goToNext,
    goToToday,
    filterEventsForRange,
    getEventsForDate,
  };
}
