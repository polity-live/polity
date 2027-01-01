/**
 * Date helper functions for calendar views
 */
import { useLanguageStore } from '@/features/shared/global-state/language.store';
import { endOfMonth, endOfWeek, startOfMonth, startOfWeek } from 'date-fns';

const currentLocale = () => (useLanguageStore.getState().language === 'de' ? 'de-DE' : 'en-US');

export { endOfMonth, endOfWeek, startOfMonth, startOfWeek };

export const isSameDay = (date1: Date | string | number, date2: Date): boolean => {
  const d1 = new Date(date1);
  const d2 = new Date(date2);
  return (
    d1.getFullYear() === d2.getFullYear() &&
    d1.getMonth() === d2.getMonth() &&
    d1.getDate() === d2.getDate()
  );
};

export const isDateInRange = (date: Date | string | number, start: Date, end: Date): boolean => {
  const d = new Date(date);
  return d >= start && d <= end;
};

export const formatDate = (date: Date): string => {
  return date.toLocaleDateString(currentLocale(), {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
};

export const formatWeekRange = (date: Date): string => {
  const start = startOfWeek(date);
  const end = endOfWeek(date);
  return `${start.toLocaleDateString(currentLocale(), { month: 'short', day: 'numeric' })} - ${end.toLocaleDateString(currentLocale(), { month: 'short', day: 'numeric', year: 'numeric' })}`;
};

export const formatMonth = (date: Date): string => {
  return date.toLocaleDateString(currentLocale(), {
    month: 'long',
    year: 'numeric',
  });
};

export const formatTime = (date: string | number | Date): string => {
  return new Date(date).toLocaleTimeString(currentLocale(), {
    hour: 'numeric',
    minute: '2-digit',
  });
};

export const getWeekDays = (selectedDate: Date): Date[] => {
  const start = startOfWeek(selectedDate);
  const days = [];
  for (let i = 0; i < 7; i++) {
    const date = new Date(start);
    date.setDate(start.getDate() + i);
    days.push(date);
  }
  return days;
};
