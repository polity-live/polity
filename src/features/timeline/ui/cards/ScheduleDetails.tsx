import { Clock, MapPin } from 'lucide-react';
import { getEntityToneClasses } from '@/features/shared/theme';
import { cn } from '@/features/shared/utils/utils';

function formatters(locale: string) {
  return {
    month: new Intl.DateTimeFormat(locale, { month: 'short' }),
    time: new Intl.DateTimeFormat(locale, { timeStyle: 'short' }),
    relative: new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }),
  };
}

const labels = { en: formatters('en-US'), de: formatters('de-DE') };

export function scheduleLabels(start: Date, language?: string, end?: Date) {
  const format = labels[language?.startsWith('de') ? 'de' : 'en'];
  const hasRange = end && end.getTime() > start.getTime();
  return {
    day: String(start.getDate()),
    month: format.month.format(start).toUpperCase(),
    time: hasRange ? format.time.formatRange(start, end) : format.time.format(start),
  };
}

export function relativeDay(label: string | null, language?: string) {
  if (!label || !language?.startsWith('de')) return label;
  const text = labels.de.relative.format(label === 'Today' ? 0 : 1, 'day');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

interface ScheduleDetailsProps {
  day: string;
  month: string;
  time: string;
  dateLabel?: string | null;
  location?: string | null;
  groupedByDate?: boolean;
}

/** Calendar sections already provide the full date. In feeds the card stands alone. */
export function ScheduleDetails({
  day,
  month,
  time,
  dateLabel,
  location,
  groupedByDate,
}: ScheduleDetailsProps) {
  return (
    <div
      data-slot="schedule-details"
      className="mt-3 flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 text-sm"
    >
      <div
        data-slot="event-date-chip"
        className={cn(
          'inline-flex max-w-full flex-wrap items-center gap-x-2 gap-y-1 font-semibold tabular-nums',
          !groupedByDate && 'rounded-lg px-2.5 py-1.5',
          !groupedByDate && getEntityToneClasses('event').softSurface
        )}
      >
        {groupedByDate ? (
          <Clock aria-hidden className="text-muted-foreground size-4 shrink-0" />
        ) : (
          <span>
            {dateLabel ? dateLabel + ' · ' : ''}
            {day} {month}
          </span>
        )}
        <span className={cn(!groupedByDate && 'text-muted-foreground font-medium')}>{time}</span>
      </div>
      {location && (
        <div className="text-muted-foreground flex min-w-0 flex-1 basis-44 items-start gap-1.5 text-[0.8125rem]">
          <MapPin aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span className="line-clamp-2 [overflow-wrap:anywhere]" title={location}>
            {location}
          </span>
        </div>
      )}
    </div>
  );
}
