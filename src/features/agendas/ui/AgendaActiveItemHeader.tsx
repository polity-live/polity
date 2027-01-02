'use client';

import { RichTextPreview } from '@/features/shared/ui/rich-text/RichTextPreview';
import type { ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowRight, Clock3, Timer } from 'lucide-react';
import { format, formatDistanceToNow, formatDuration } from 'date-fns';
import { de, enUS } from 'date-fns/locale';

import { useTranslation } from '@/features/shared/hooks/use-translation';
import { BadgeControl } from '@/features/shared/ui/status';
import { cn } from '@/features/shared/utils/utils';
import { AgendaStatusBadge, AgendaTypeBadge } from './AgendaBadges';
import type { AgendaItemStatus } from './AgendaCard';
import { getAgendaDisplayType, type AgendaCardPerson } from '../logic/agendaUiHelpers';
import { AgendaPersonAttribution } from './AgendaPersonAttribution';

type AgendaHeaderDate = Date | number | string | null | undefined;

export interface AgendaActiveItemTiming {
  startAt?: AgendaHeaderDate;
  endAt?: AgendaHeaderDate;
  votingEndAt?: AgendaHeaderDate;
  durationMinutes?: number | null;
  startIsEstimated?: boolean;
  endIsEstimated?: boolean;
}

export interface AgendaActiveItemHeaderProps {
  topLabel?: string | null;
  isLive?: boolean;
  status: AgendaItemStatus | 'active';
  type: string;
  title: string;
  description?: unknown;
  person?: AgendaCardPerson;
  amendmentId?: string | null;
  group?: { id: string; name?: string | null } | null;
  timing?: AgendaActiveItemTiming;
  action?: ReactNode;
  className?: string;
}

interface TimingEntry {
  id: 'start' | 'end' | 'voting-end';
  date: Date;
  labelKey: string;
  fallback: string;
}

function toValidDate(value: AgendaHeaderDate) {
  if (value == null) return null;
  const date = value instanceof Date ? value : new Date(value);
  return date.getTime() > 0 ? date : null;
}

function isDistinctTime(first: Date, second: Date | null) {
  if (!second) return true;
  return Math.abs(first.getTime() - second.getTime()) > 60_000;
}

export function getAgendaActiveItemTimingEntries(timing?: AgendaActiveItemTiming): TimingEntry[] {
  if (!timing) return [];

  const startAt = toValidDate(timing.startAt);
  const endAt = toValidDate(timing.endAt);
  const votingEndAt = toValidDate(timing.votingEndAt);
  const entries: TimingEntry[] = [];

  if (startAt) {
    entries.push({
      id: 'start',
      date: startAt,
      labelKey: timing.startIsEstimated
        ? 'features.events.agenda.estimatedStartAt'
        : 'features.events.agenda.startedAt',
      fallback: timing.startIsEstimated ? 'Estimated start' : 'Started',
    });
  }
  if (endAt) {
    entries.push({
      id: 'end',
      date: endAt,
      labelKey: timing.endIsEstimated
        ? 'features.events.agenda.estimatedCompleteAt'
        : 'features.events.agenda.completedAt',
      fallback: timing.endIsEstimated ? 'Estimated end' : 'Completed',
    });
  }
  if (votingEndAt && isDistinctTime(votingEndAt, endAt)) {
    entries.push({
      id: 'voting-end',
      date: votingEndAt,
      labelKey: 'features.events.agenda.votingEnd',
      fallback: 'Voting end',
    });
  }

  return entries;
}

export function AgendaActiveItemHeader({
  action,
  amendmentId,
  className,
  description,
  group,
  isLive = false,
  person,
  status,
  timing,
  title,
  topLabel,
  type,
}: AgendaActiveItemHeaderProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language === 'de' ? de : enUS;
  const minutes = timing?.durationMinutes ?? 0;
  const durationLabel =
    minutes < 120
      ? minutes + ' ' + t('common.minutes', 'min')
      : formatDuration(
          {
            days: Math.floor(minutes / 1440),
            hours: Math.floor(minutes / 60) % 24,
            minutes: minutes % 60,
          },
          { locale }
        );
  const timingEntries = getAgendaActiveItemTimingEntries(timing);
  const primaryEntries = timingEntries.filter(entry => entry.id === 'start' || entry.id === 'end');
  const votingEndEntry = timingEntries.find(entry => entry.id === 'voting-end');

  const renderTimingEntry = (entry: TimingEntry) => (
    <div key={entry.id} data-agenda-time={entry.id} className="min-w-0 space-y-0.5">
      <div className="text-muted-foreground text-xs font-medium">
        {t(entry.labelKey, entry.fallback)}
      </div>
      <time
        className="block text-sm font-semibold tabular-nums"
        dateTime={entry.date.toISOString()}
      >
        {format(entry.date, 'P p', { locale })}
      </time>
      <div className="text-muted-foreground text-xs">
        {formatDistanceToNow(entry.date, { addSuffix: true, locale })}
      </div>
    </div>
  );

  return (
    <header className={cn('space-y-3 pt-1 pb-1', className)} data-agenda-active-item-header>
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          {topLabel ? <BadgeControl variant="outline">{topLabel}</BadgeControl> : null}
          {isLive ? (
            <BadgeControl variant="default" pulse>
              {t('features.events.stream.live', 'LIVE')}
            </BadgeControl>
          ) : null}
          <AgendaStatusBadge status={status} />
          <AgendaTypeBadge type={getAgendaDisplayType(type)} />
        </div>

        {action ? <div className="flex shrink-0 items-center gap-2">{action}</div> : null}
      </div>
      <div className="min-w-0 space-y-2 [overflow-wrap:anywhere]">
        <div className="space-y-1.5">
          <h1 className="text-[1.65rem] leading-tight font-bold tracking-tight [overflow-wrap:anywhere] sm:text-4xl">
            {amendmentId ? (
              <Link
                to="/amendment/$id"
                params={{ id: amendmentId }}
                className="hover:text-primary focus-visible:ring-ring rounded-sm hover:underline focus-visible:ring-2 focus-visible:outline-none"
              >
                {title}
              </Link>
            ) : (
              title
            )}
          </h1>
          <RichTextPreview
            className="text-muted-foreground max-w-4xl whitespace-pre-wrap"
            content={description}
          />
        </div>

        {person ? <AgendaPersonAttribution person={person} /> : null}

        {group?.id && group.name ? (
          <Link
            to="/group/$id"
            params={{ id: group.id }}
            className="text-muted-foreground hover:text-foreground inline-flex text-sm font-medium hover:underline"
          >
            {group.name}
          </Link>
        ) : null}
      </div>

      {primaryEntries.length > 0 || votingEndEntry || timing?.durationMinutes ? (
        <div data-agenda-times className="flex flex-wrap items-center gap-x-4 gap-y-3 pt-1">
          <Clock3 className="text-muted-foreground h-4 w-4 shrink-0" />
          {primaryEntries.map((entry, index) => (
            <div key={entry.id} className="contents">
              {index > 0 ? <ArrowRight className="text-muted-foreground h-4 w-4" /> : null}
              {renderTimingEntry(entry)}
            </div>
          ))}
          {votingEndEntry ? renderTimingEntry(votingEndEntry) : null}
          {timing?.durationMinutes ? (
            <BadgeControl variant="secondary" className="ml-auto">
              <Timer className="mr-1 h-3.5 w-3.5" />
              {durationLabel}
            </BadgeControl>
          ) : null}
        </div>
      ) : null}
    </header>
  );
}
