import { useMemo } from 'react';
import { useQuery } from '@/zero/observed-query';
import { queries } from '../queries';

/**
 * Returns a user's meeting offers that have not been cancelled.
 */
export function useMeetingsByCreator(userId?: string) {
  const [events, result] = useQuery(userId ? queries.events.byCreator({ userId }) : undefined);

  const meetings = useMemo(
    () =>
      (events ?? []).filter(
        event =>
          event.meeting_type != null && event.meeting_type !== '' && event.status !== 'cancelled'
      ),
    [events]
  );

  return {
    meetings,
    isLoading: result.type === 'unknown',
  };
}

/**
 * Counts bookings for a specific instance of a meeting event.
 * Excludes the organizer (creator) from counting.
 */
export function getInstanceBookingCount(
  participants: readonly { user_id: string; instance_date?: number | null }[],
  creatorId: string,
  instanceDate: number | null,
  bookingCounts?: Readonly<Record<string, number>> | null
): number {
  const visibleCount = participants.filter(p => {
    if (p.user_id === creatorId) return false;
    if (instanceDate === null || instanceDate === undefined) {
      return p.instance_date === null || p.instance_date === undefined || p.instance_date === 0;
    }
    return p.instance_date === instanceDate;
  }).length;
  // Participant rows may be filtered for visitors. Keep their optimistic booking visible
  // while the count from the server catches up.
  return Math.max(bookingCounts?.[String(instanceDate ?? 0)] ?? 0, visibleCount);
}

/**
 * Checks if a specific user has booked a specific instance.
 */
export function isBookedByUser(
  participants: readonly { user_id: string; instance_date?: number | null }[],
  userId: string,
  instanceDate: number | null
): boolean {
  return participants.some(p => {
    if (p.user_id !== userId) return false;
    if (instanceDate === null || instanceDate === undefined) {
      return p.instance_date === null || p.instance_date === undefined || p.instance_date === 0;
    }
    return p.instance_date === instanceDate;
  });
}
