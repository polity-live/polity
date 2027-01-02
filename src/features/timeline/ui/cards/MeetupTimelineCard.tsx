'use client';

import { ScheduleDetails, relativeDay, scheduleLabels } from './ScheduleDetails';
import { getSemanticToneClasses } from '@/features/shared/theme';
import { BadgeControl } from '@/features/shared/ui/status';
import { isToday, isTomorrow } from 'date-fns';
import { ExternalLink, Trash2, Users, Video } from 'lucide-react';
import {
  useTranslation,
  translate as translateText,
} from '@/features/shared/hooks/use-translation';
import { Avatar, AvatarFallback, AvatarImage } from '@/features/shared/ui/ui/avatar';
import { Button } from '@/features/shared/ui/ui/button';
import { cn } from '@/features/shared/utils/utils';
import { normalizeTimelineText } from '@/features/timeline/logic/normalizeTimelineText';
import {
  TimelineCardBase,
  TimelineCardHeader,
  TimelineCardContent,
  TimelineCardActions,
  TimelineCardBadge,
} from './TimelineCardBase';

type MeetupDate = string | number | Date;

export interface MeetupTimelineCardProps {
  meetup: {
    id: string;
    title: string;
    status?: string | null;
    description?: unknown;
    startDate: MeetupDate;
    endDate?: MeetupDate;
    meetingType?: string | null;
    organizerName?: string;
    location?: string | null;
    onlineUrl?: string | null;
    bookingCount?: number;
    maxBookings?: number | null;
    isBookedByMe?: boolean;
    isOwner?: boolean;
    isBookable?: boolean;
    isRecurringInstance?: boolean;
    participants?: {
      id: string;
      name?: string | null;
      avatar?: string | null;
    }[];
  };
  href?: string;
  onSelect?: () => void;
  onBook?: () => void;
  onCancel?: () => void;
  onDelete?: () => void;
  groupedByDate?: boolean;
  className?: string;
}

export function getMeetupDateLabel(date: Date): string | null {
  if (isToday(date)) return 'Today';
  if (isTomorrow(date)) return 'Tomorrow';
  return null;
}

export function getMeetupTimelineState(
  startDate: Date,
  endDate: Date
): 'live' | 'upcoming' | 'past' {
  const now = Date.now();

  if (endDate.getTime() < now) {
    return 'past';
  }

  if (startDate.getTime() <= now && endDate.getTime() >= now) {
    return 'live';
  }

  return 'upcoming';
}

export function getMeetupStateClassName(options: {
  isPast: boolean;
  isBookedByMe: boolean;
  isBookable: boolean;
  isFull: boolean;
}) {
  if (options.isBookedByMe) {
    return getSemanticToneClasses('success').border;
  }

  if (options.isBookable && !options.isFull && !options.isPast) {
    return getSemanticToneClasses('info').border;
  }

  if (options.isPast) {
    return 'border-border';
  }

  return undefined;
}

export function MeetupTimelineCard({
  meetup,
  href,
  onSelect,
  onBook,
  onCancel,
  onDelete,
  groupedByDate,
  className,
}: MeetupTimelineCardProps) {
  const { t, language } = useTranslation();

  const startDate = new Date(meetup.startDate);
  const endDate = meetup.endDate ? new Date(meetup.endDate) : startDate;
  const bookingCount = meetup.bookingCount ?? meetup.participants?.length ?? 0;
  const maxBookings = Math.max(1, meetup.maxBookings ?? 1);
  const state = getMeetupTimelineState(startDate, endDate);
  const isCancelled = meetup.status === 'cancelled';
  const isPast = state === 'past';
  const isFull = bookingCount >= maxBookings;
  const isBookedByMe = Boolean(meetup.isBookedByMe);
  const isOwner = Boolean(meetup.isOwner);
  const isBookable = Boolean(meetup.isBookable) && !isCancelled;
  const canBook = Boolean(onBook) && !isOwner && isBookable && !isBookedByMe && !isFull && !isPast;
  const canCancel = Boolean(onCancel) && !isOwner && isBookedByMe && !isPast;
  const canDelete =
    Boolean(onDelete) && isOwner && !isCancelled && !isPast && !meetup.isRecurringInstance;
  const dateLabel = getMeetupDateLabel(startDate);
  const participantLabel =
    bookingCount === 1
      ? t('features.calendar.eventCard.participant', { count: bookingCount })
      : t('features.calendar.eventCard.participantPlural', { count: bookingCount });
  const meetingTypeLabel =
    meetup.meetingType === 'public-meeting'
      ? t('features.calendar.eventCard.publicMeeting')
      : meetup.meetingType === 'one-on-one'
        ? t('features.calendar.eventCard.privateMeeting')
        : t('features.calendar.eventCard.meeting');
  const participants = meetup.participants ?? [];
  const meetupDescription = normalizeTimelineText(meetup.description);
  const dangerTone = getSemanticToneClasses('danger');

  return (
    <TimelineCardBase
      data-action-id="timeline.meetup.open"
      data-action-kind="navigation"
      contentType="meetup"
      className={cn(
        getMeetupStateClassName({
          isPast,
          isBookedByMe: isBookedByMe && !isCancelled,
          isBookable,
          isFull,
        }),
        className
      )}
      onClick={onSelect}
      href={href}
    >
      <TimelineCardHeader
        contentType="meetup"
        title={meetup.title || t('features.calendar.eventCard.meeting')}
        href={href}
        subtitle={meetup.organizerName}
        badge={
          isCancelled ? (
            <BadgeControl variant="secondary">
              {t('features.events.detail.status.cancelled')}
            </BadgeControl>
          ) : state === 'live' ? (
            <BadgeControl variant="destructive" pulse>
              <span className={cn('h-2 w-2 rounded-full', dangerTone.dot)} />
              {t('features.timeline.cards.happeningNow')}
            </BadgeControl>
          ) : (
            <TimelineCardBadge
              label={meetingTypeLabel}
              icon={meetup.meetingType === 'public-meeting' ? Users : Video}
            />
          )
        }
      >
        <ScheduleDetails
          {...scheduleLabels(startDate, language, endDate)}
          dateLabel={relativeDay(dateLabel, language)}
          location={meetup.location}
          groupedByDate={groupedByDate}
        />
      </TimelineCardHeader>

      <TimelineCardContent>
        {meetupDescription && (
          <p className="text-muted-foreground mb-3 line-clamp-2 text-sm">{meetupDescription}</p>
        )}

        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {isOwner && (
            <BadgeControl variant="secondary">
              {t('features.calendar.eventCard.yourMeeting')}
            </BadgeControl>
          )}
          {!isCancelled && !isOwner && isBookedByMe && (
            <BadgeControl tone="successTint">{t('features.calendar.meeting.booked')}</BadgeControl>
          )}
          {!isCancelled && !isBookedByMe && isFull && (
            <BadgeControl variant="outline">
              {t('features.calendar.meeting.fullyBooked')}
            </BadgeControl>
          )}
          {!isBookedByMe && !isFull && !isPast && isBookable && (
            <BadgeControl variant="outline" borderStyle="dashed">
              {t('features.calendar.meeting.available')}
            </BadgeControl>
          )}
          {!isCancelled && isPast && (
            <BadgeControl variant="secondary">
              {translateText('generated.inline.1161_past_405c12fb')}
            </BadgeControl>
          )}
          <div className="text-muted-foreground flex items-center gap-2 text-sm tabular-nums">
            <Users className="h-4 w-4" />
            <span>
              {participantLabel}
              {maxBookings > 1 ? ` / ${maxBookings}` : ''}
            </span>
          </div>
        </div>
        {participants.length > 0 && (
          <div className="mt-3 flex items-center gap-2">
            <div className="flex -space-x-2">
              {participants.slice(0, 5).map(participant => (
                <Avatar key={participant.id} className="border-background h-7 w-7 border-2">
                  <AvatarImage src={participant.avatar ?? undefined} />
                  <AvatarFallback className="text-xs">
                    {participant.name?.[0]?.toUpperCase() || 'U'}
                  </AvatarFallback>
                </Avatar>
              ))}
            </div>
          </div>
        )}

        {meetup.onlineUrl && !isCancelled && (
          <div className="mt-3">
            <a
              data-action-id="timeline.meetup.online.open"
              data-action-kind="navigation"
              href={meetup.onlineUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary inline-flex min-h-9 items-center gap-1.5 text-sm font-medium underline-offset-4 hover:underline"
              onClick={event => event.stopPropagation()}
            >
              <Video className="h-4 w-4" />
              {translateText('generated.inline.1162_open_online_meeting_link_ec74dc3b')}
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        )}
      </TimelineCardContent>

      {(canBook || canCancel || canDelete) && (
        <TimelineCardActions>
          {canBook && (
            <Button
              data-action-id="timeline.meetup.booking.create"
              data-action-kind="async-action"
              size="sm"
              onClick={onBook}
            >
              {translateText('generated.inline.1163_book_meeting_1b8711e4')}
            </Button>
          )}
          {canCancel && (
            <Button
              data-action-id="timeline.meetup.booking.cancel"
              data-action-kind="async-action"
              size="sm"
              variant="outline"
              onClick={onCancel}
            >
              {translateText('generated.inline.1164_cancel_booking_c6085eb5')}
            </Button>
          )}
          {canDelete && (
            <Button
              data-action-id="timeline.meetup.delete"
              data-action-kind="async-action"
              aria-label={translateText('generated.inline.0167_delete_6d432a50')}
              size="sm"
              variant="ghost"
              onClick={onDelete}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
        </TimelineCardActions>
      )}
    </TimelineCardBase>
  );
}
