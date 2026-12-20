import { useCallback } from 'react';
import { useZero } from '@rocicorp/zero/react';
import { gatedToast as toast } from '@/features/notifications/utils/gated-toast';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { mutators } from '../mutators';
import { trackServerFinalization } from '../mutate-with-server-check';

/**
 * Action hook for meeting bookings (meetings as events).
 * The booking state updates optimistically. Feedback follows server confirmation.
 */
export function useMeetingActions() {
  const zero = useZero();
  const { t } = useTranslation();

  const bookMeeting = useCallback(
    (eventId: string, instanceDate?: number | null) => {
      const result = zero.mutate(
        mutators.events.bookMeeting({
          event_id: eventId,
          instance_date: instanceDate ?? null,
        })
      );
      trackServerFinalization(result, {
        onSuccess: () => toast.success(t('features.meet.toasts.booked')),
        onError: () => toast.error(t('features.meet.toasts.bookFailed')),
      });
      return result;
    },
    [zero, t]
  );

  const cancelMeetingBooking = useCallback(
    (eventId: string, instanceDate?: number | null) => {
      const result = zero.mutate(
        mutators.events.cancelMeetingBooking({
          event_id: eventId,
          instance_date: instanceDate ?? null,
        })
      );
      trackServerFinalization(result, {
        onSuccess: () => toast.success(t('features.meet.toasts.bookingCancelled')),
        onError: () => toast.error(t('features.meet.toasts.cancelFailed')),
      });
      return result;
    },
    [zero, t]
  );

  return { bookMeeting, cancelMeetingBooking };
}
