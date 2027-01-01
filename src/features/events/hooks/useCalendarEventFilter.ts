import { useState, useMemo, useCallback } from 'react';
import type { CalendarEvent } from '@/features/events/hooks/useCalendarView';
import { filterCalendarEvents } from '@/features/events/logic/filterCalendarEvents';
import { parseLocalDateInput } from '@/features/shared/logic/localDateTime';

interface CalendarEventFilterOptions {
  selectedGroupId?: string;
  onDateSelect?: (date: Date) => void;
}

export function useCalendarEventFilter(
  events: CalendarEvent[],
  options: CalendarEventFilterOptions = {}
) {
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFilter, updateDateFilter] = useState('');
  const { selectedGroupId, onDateSelect } = options;
  const setDateFilter = useCallback(
    (value: string) => {
      updateDateFilter(value);
      const date = parseLocalDateInput(value);
      if (date) onDateSelect?.(date);
    },
    [onDateSelect]
  );

  const filteredBySearch = useMemo(() => {
    return filterCalendarEvents(events, {
      searchQuery,
      dateFilter,
      selectedGroupId,
    });
  }, [dateFilter, events, searchQuery, selectedGroupId]);

  const clearFilters = useCallback(() => {
    setSearchQuery('');
    updateDateFilter('');
  }, []);

  const hasActiveFilters = searchQuery !== '' || dateFilter !== '' || !!selectedGroupId;

  return {
    searchQuery,
    setSearchQuery,
    dateFilter,
    setDateFilter,
    filteredBySearch,
    clearFilters,
    hasActiveFilters,
  };
}
