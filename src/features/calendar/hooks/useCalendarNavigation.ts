import { useCallback } from 'react';
import { addDays, addMonths, addWeeks } from 'date-fns';
import { CalendarView } from '../types/calendar.types';

export const useCalendarNavigation = (
  view: CalendarView,
  selectedDate: Date,
  setSelectedDate: (date: Date) => void
) => {
  const shift = view === 'day' ? addDays : view === 'week' ? addWeeks : addMonths;
  const goToPrevious = useCallback(
    () => setSelectedDate(shift(selectedDate, -1)),
    [selectedDate, setSelectedDate, shift]
  );

  const goToNext = useCallback(
    () => setSelectedDate(shift(selectedDate, 1)),
    [selectedDate, setSelectedDate, shift]
  );

  const goToToday = useCallback(() => {
    setSelectedDate(new Date());
  }, [setSelectedDate]);

  return {
    goToPrevious,
    goToNext,
    goToToday,
  };
};
