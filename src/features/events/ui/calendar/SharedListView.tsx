import { EntityListRow } from '@/features/shared/ui/collections/EntityListRow';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import type { CalendarEvent } from '@/features/events/hooks/useCalendarView';
import { getBaseEventId } from '@/features/calendar/logic/eventIdUtils';
import { EventTimelineCard } from '@/features/timeline/ui/cards/EventTimelineCard';
import { MeetupTimelineCard } from '@/features/timeline/ui/cards/MeetupTimelineCard';
import { CalendarChronologicalListView } from '@/features/shared/ui/calendar';
import { PolityZeroListView } from '@/features/shared/virtualization';
import { queries } from '@/zero/queries';
import { Skeleton } from '@/features/shared/ui/ui/skeleton';
import type { CSSProperties } from 'react';
import { PreviewButton } from '@/features/shared/ui/preview/WorkspacePreview';

interface SharedListViewProps {
  compact?: boolean;
  events: CalendarEvent[];
  selectedDate: Date;
  onEventSelect: (event: CalendarEvent) => void;
  queryScope?: { groupId?: string; creatorId?: string; query?: string };
}

function toTimelineEvent(event: CalendarEvent) {
  return {
    id: getBaseEventId(event.id),
    title: event.title,
    status: event.status,
    description: event.description,
    startDate: new Date(event.start_date),
    endDate: event.end_date ? new Date(event.end_date) : undefined,
    location: event.location,
    attendeeCount: event.attendeeCount,
    organizerName: event.organizer?.name || event.organizerName,
    organizerId: event.organizer?.id,
    groupName: event.groupName ?? undefined,
    groupId: event.group_id ?? undefined,
    isCoHosted: event.isCoHosted,
    hashtags: event.hashtags,
  };
}

function toMeetupEvent(event: CalendarEvent) {
  return {
    id: getBaseEventId(event.id),
    title: event.title,
    status: event.status,
    description: event.description,
    startDate: event.start_date,
    endDate: event.end_date,
    meetingType: event.meeting_type,
    organizerName: event.organizer?.name || event.organizerName,
    location: event.location,
    onlineUrl: event.location_url ?? event.stream_url,
    bookingCount: event.bookingCount,
    maxBookings: event.max_bookings,
    isBookedByMe: event.isBookedByMe,
    isOwner: event.isOwner,
    isBookable: event.is_bookable,
  };
}

export function SharedListView({
  compact = false,
  events,
  selectedDate,
  onEventSelect,
  queryScope,
}: SharedListViewProps) {
  const { t, language } = useTranslation();

  const renderCalendarEvent = (event: CalendarEvent) => {
    if (compact) {
      const cancellationLabel =
        event.status === 'cancelled' ? t('features.events.detail.status.cancelled') : null;
      const summary = [event.groupName, event.location].filter(Boolean).join(' · ');
      return (
        <EntityListRow
          type="event"
          title={event.title}
          summary={
            cancellationLabel ? (
              <>
                <span>{cancellationLabel}</span>
                {summary && ` · ${summary}`}
              </>
            ) : (
              summary
            )
          }
          metadata={new Intl.DateTimeFormat(language, {
            hour: '2-digit',
            minute: '2-digit',
          }).format(event.start_date)}
          onOpen={() => onEventSelect(event)}
          actionId="calendar.compact.event.open"
          actions={
            !event.isMeeting ? <PreviewButton href={`/event/${getBaseEventId(event.id)}`} /> : null
          }
        />
      );
    }
    const content = event.isMeeting ? (
      <MeetupTimelineCard
        groupedByDate
        meetup={toMeetupEvent(event)}
        onSelect={() => onEventSelect(event)}
      />
    ) : (
      <EventTimelineCard
        groupedByDate
        event={toTimelineEvent(event)}
        onSelect={() => onEventSelect(event)}
      />
    );

    return event.tutorial_run_id ? (
      <div data-tutorial-anchor="tutorial-first-event">{content}</div>
    ) : (
      content
    );
  };

  if (queryScope) {
    const context = {
      ...queryScope,
      from: null,
      to: null,
      order: 'ascending' as const,
    };
    return (
      <PolityZeroListView<any, { start_date: number; id: string }, typeof context>
        context={context}
        historyKey={`calendar-${compact ? 'compact' : 'list'}-${queryScope.groupId ?? queryScope.creatorId ?? 'all'}`}
        estimateSize={compact ? 96 : 300}
        getRowKey={event => event.id}
        toStartRow={event => ({ start_date: event.start_date, id: event.id })}
        getPageQuery={({ limit, start, dir, settled }) => ({
          query: queries.events.calendarPage({
            ...context,
            query: queryScope.query ?? '',
            limit,
            start,
            dir,
          }) as never,
          options: { ttl: settled ? ('5m' as const) : ('none' as const) },
        })}
        getSingleQuery={({ id, settled }) => ({
          query: queries.events.byId({ id }) as never,
          options: { ttl: settled ? ('5m' as const) : ('none' as const) },
        })}
        renderRow={(row, index) => {
          const rowEvents = events
            .filter(event => getBaseEventId(event.id) === row.id)
            .sort((left, right) => left.start_date - right.start_date);
          return (
            <section
              className={compact ? 'pb-2' : 'space-y-3 pb-5'}
              data-calendar-base-event={row.id}
            >
              {(rowEvents.length > 0 ? rowEvents : [row as CalendarEvent]).map(event => (
                <div key={event.id} className="space-y-2">
                  <h3 className="text-muted-foreground text-sm font-semibold">
                    {new Date(event.start_date).toLocaleDateString(
                      language === 'de' ? 'de-DE' : 'en-US',
                      {
                        weekday: 'long',
                        day: 'numeric',
                        month: 'long',
                        year:
                          new Date(event.start_date).getFullYear() !== new Date().getFullYear()
                            ? 'numeric'
                            : undefined,
                      }
                    )}
                  </h3>
                  <div
                    className="civic-load-card-place"
                    style={{ '--civic-load-index': Math.min(index, 11) } as CSSProperties}
                  >
                    {renderCalendarEvent(event)}
                  </div>
                </div>
              ))}
            </section>
          );
        }}
        renderSkeleton={() => (
          <Skeleton className={compact ? 'h-16 w-full rounded' : 'h-64 w-full rounded-xl'} />
        )}
        renderEmpty={() => (
          <p className="text-muted-foreground py-12 text-center">
            {t('features.calendar.dayView.noEvents')}
          </p>
        )}
        className="h-[clamp(18rem,68dvh,60rem)] overflow-auto"
      />
    );
  }

  return (
    <CalendarChronologicalListView
      items={events}
      selectedDate={selectedDate}
      getItemDate={event => event.start_date}
      getItemKey={event => event.id}
      emptyText={t('features.calendar.dayView.noEvents')}
      itemMotion="place"
      renderItem={renderCalendarEvent}
    />
  );
}
