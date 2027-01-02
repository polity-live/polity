import { EntityWikiMedia } from '@/features/shared/ui/wiki/EntityWikiMedia';
import { WikiHeader } from '@/features/shared/ui/wiki/WikiHeader';
import type { ComponentProps } from 'react';

import { PageSkeleton } from '@/features/shared/ui/feedback';
import { StatsBar } from '@/features/shared/ui/layout';
import { InfoTabs } from '@/features/shared/ui/wiki/InfoTabs.tsx';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { CancelledEventBanner } from '@/features/events/ui/CancelledEventBanner';
import { MeetingActions } from './MeetingActions';
import { MeetingDetails } from './MeetingDetails';
import { MeetingHeader } from './MeetingHeader';
import { MeetingParticipants } from './MeetingParticipants';

type MeetingPageViewProps =
  | { state: 'loading' }
  | { state: 'not-found' }
  | {
      state: 'ready';
      title: string;
      isPublic: boolean;
      owner: {
        id: string;
        name?: string;
        avatar?: string;
      };
      meetingType: string;
      bookingCount: number;
      meetingId: string;
      description: string;
      isAuthenticated: boolean;
      isOwner: boolean;
      hasBooked: boolean;
      isAvailable: boolean;
      isPast: boolean;
      cancellation?: { reason?: string; at?: number };
      startTime: string | number;
      endTime: string | number;
      participants: ComponentProps<typeof MeetingParticipants>['bookings'];
      about?: ComponentProps<typeof InfoTabs>['about'];
      onBook: () => void;
      onCancelBooking: () => void;
      onNavigateCalendar: () => void;
      onNavigateEdit: () => void;
    };

export function MeetingPageView(props: MeetingPageViewProps) {
  const { t } = useTranslation();

  if (props.state === 'loading') {
    return <PageSkeleton label={t('features.meet.page.loadingMeeting')} />;
  }

  if (props.state === 'not-found') {
    return (
      <div className="py-12 text-center">
        <h1 className="mb-4 text-2xl font-bold">{t('features.meet.page.notFound')}</h1>
        <p className="text-muted-foreground">{t('features.meet.page.notFoundDescription')}</p>
      </div>
    );
  }

  return (
    <div data-meeting-page>
      <WikiHeader media={<EntityWikiMedia coverId={props.meetingId} alt={props.title} />}>
        <MeetingHeader
          title={props.title}
          isPublic={props.isPublic}
          owner={props.owner}
          meetingType={props.meetingType}
        />

        {props.cancellation ? (
          <CancelledEventBanner
            cancellationReason={props.cancellation.reason}
            cancelledAt={props.cancellation.at}
          />
        ) : null}

        <StatsBar
          items={[{ value: props.bookingCount, label: t('components.labels.participants') }]}
        />

        <MeetingActions
          meetingId={props.meetingId}
          title={props.title}
          description={props.description}
          isAuthenticated={props.isAuthenticated}
          isOwner={props.isOwner}
          hasBooked={props.hasBooked}
          isAvailable={props.isAvailable}
          isPast={props.isPast}
          onBook={props.cancellation ? undefined : props.onBook}
          onCancelBooking={props.onCancelBooking}
          onNavigateCalendar={props.onNavigateCalendar}
          onNavigateEdit={props.onNavigateEdit}
        />
      </WikiHeader>
      <MeetingDetails
        startTime={props.startTime}
        endTime={props.endTime}
        meetingType={props.meetingType}
        isAvailable={props.isAvailable}
        isPast={props.isPast}
        isCancelled={Boolean(props.cancellation)}
      />

      <MeetingParticipants bookings={props.participants} count={props.bookingCount} />

      {props.about ? <InfoTabs about={props.about} contact={{}} className="mb-12" /> : null}
    </div>
  );
}
