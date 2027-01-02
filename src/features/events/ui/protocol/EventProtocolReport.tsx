import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { FileText } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader } from '@/features/shared/ui/ui/card';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { RichTextPreview } from '@/features/shared/ui/rich-text';
import { getLocalizedVoteChoiceLabel } from '@/features/shared/ui/voting/voteChoiceLabels';
import type { ProtocolItem, ProtocolResult, ProtocolSnapshot } from '@/zero/event-protocols/schema';

const copy = 'features.events.protocol';

function dateFormatter(
  language: string,
  timeZone?: string | null,
  dateStyle: 'medium' | 'long' = 'long'
) {
  const format: Intl.DateTimeFormatOptions = { dateStyle, timeStyle: 'short' };
  try {
    return new Intl.DateTimeFormat(language, { ...format, timeZone: timeZone ?? undefined });
  } catch {
    return new Intl.DateTimeFormat(language, format);
  }
}

function Result({ result }: { result: ProtocolResult }) {
  const { t } = useTranslation();
  if (result.kind === 'pending') {
    return <p className="text-muted-foreground text-sm">{t(`${copy}.pendingResult`)}</p>;
  }

  return (
    <div className="space-y-1 text-sm tabular-nums">
      <p className="font-medium">
        {result.kind === 'vote'
          ? t(`${copy}.outcomes.${result.outcome}`)
          : result.winners.length
            ? t(`${copy}.elected`, {
                names: result.winners.map(name => name ?? t(`${copy}.unnamedCandidate`)).join(', '),
              })
            : t(`${copy}.noWinner`)}
      </p>
      {result.tallies.length > 0 && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {result.tallies.map(({ label, count }, index) => (
            <li key={index} className="bg-muted/50 rounded-md px-2 py-1 font-medium print:p-0">
              {result.kind === 'vote'
                ? getLocalizedVoteChoiceLabel(
                    label ?? t('common.formats.numberedChoice', { number: index + 1 }),
                    t
                  )
                : (label ?? t(`${copy}.unnamedCandidate`))}
              {' · '}
              {count}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ProtocolAgendaMetadata({
  item,
  timeZone,
}: {
  item: ProtocolItem;
  timeZone: string | null;
}) {
  const { t, language } = useTranslation();
  const dates = dateFormatter(language, timeZone, 'medium');
  const range = (start?: number | null, end?: number | null) => {
    if (start != null && end != null && start < end) return dates.formatRange(start, end);
    return (
      (start == null ? '—' : dates.format(start)) + ' – ' + (end == null ? '—' : dates.format(end))
    );
  };
  return (
    <div
      data-protocol-metadata
      className="mt-2 grid gap-2 text-sm leading-normal [overflow-wrap:anywhere]"
    >
      <p className="text-muted-foreground">
        <span className="text-foreground font-medium">
          {t(`${copy}.statuses.${item.status ?? 'pending'}`, t(`${copy}.statuses.pending`))}
        </span>
        {item.leadName ? ` · ${item.leadName}` : null}
      </p>
      <dl className="[&>dt]:text-muted-foreground grid gap-x-4 gap-y-1.5 tabular-nums empty:hidden [&>dd]:font-medium">
        {item.plannedStartAt != null || item.plannedEndAt != null ? (
          <>
            <dt>{t(`${copy}.plannedTime`)}</dt>
            <dd>{range(item.plannedStartAt, item.plannedEndAt)}</dd>
          </>
        ) : null}
        {item.activatedAt != null || item.completedAt != null ? (
          <>
            <dt>{t(`${copy}.actualTime`)}</dt>
            <dd>{range(item.activatedAt, item.completedAt)}</dd>
          </>
        ) : null}
      </dl>
      {item.speakers?.length ? (
        <div className="space-y-1 text-sm">
          <p className="font-medium">{t(`${copy}.speakers`)}</p>
          <ol className="list-decimal ps-6">
            {item.speakers.map(speaker => (
              <li key={speaker.id}>
                {speaker.name ?? t(`${copy}.unnamedSpeaker`)}
                {speaker.startAt !== null || speaker.endAt !== null
                  ? ` · ${range(speaker.startAt, speaker.endAt)}`
                  : null}
                {speaker.completed ? null : ` · ${t(`${copy}.speakerOpen`)}`}
              </li>
            ))}
          </ol>
        </div>
      ) : null}
      {item.results.map((result, resultIndex) => (
        <Result key={resultIndex} result={result} />
      ))}
    </div>
  );
}

interface EventProtocolReportProps {
  eventId: string;
  snapshot: ProtocolSnapshot;
  publication?: { version: number; publishedAt: number; author?: string | null };
  renderSection?: (item: ProtocolItem) => ReactNode;
}

export function EventProtocolReport({
  eventId,
  snapshot,
  publication,
  renderSection,
}: EventProtocolReportProps) {
  const { t, language } = useTranslation();
  const dates = dateFormatter(language, snapshot.timeZone);
  return (
    <Card asChild className="mt-4">
      <article data-protocol-report>
        <CardHeader>
          <div className="flex min-w-0 items-start gap-4">
            <FileText className="h-8 w-8 shrink-0" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="hidden text-lg font-semibold print:block">{t(`${copy}.title`)}</p>
              <h2 className="min-w-0 text-2xl font-bold break-words">
                {snapshot.title || t(`${copy}.untitledEvent`)}
              </h2>
            </div>
          </div>
          <CardDescription>
            {publication
              ? t(`${copy}.version`, { number: publication.version })
              : t(`${copy}.draft`)}
          </CardDescription>
          {snapshot.startAt !== null ? (
            <p className="text-sm">{dates.format(snapshot.startAt)}</p>
          ) : null}
          {publication ? (
            <p className="text-muted-foreground text-sm">
              {t(`${copy}.publishedOn`, {
                date: dates.format(publication.publishedAt),
              })}
              {publication.author ? ` · ${publication.author}` : null}
            </p>
          ) : null}
        </CardHeader>
        <CardContent className="px-0 md:px-[max(64px,calc(50%-350px))]">
          {snapshot.items.length ? (
            <ol className="divide-y">
              {snapshot.items.map((item, index) => {
                return (
                  <li key={item.id} className="space-y-2 py-4 first:pt-0 last:pb-0">
                    <h3 className="text-xl leading-tight font-semibold [overflow-wrap:anywhere]">
                      <Link
                        to="/event/$id/agenda/$agendaItemId"
                        params={{ id: eventId, agendaItemId: item.id }}
                        className="hover:underline"
                        data-action-id="events.protocol.report.open-agenda-item"
                      >
                        {index + 1}. {item.title || t(`${copy}.untitledItem`)}
                      </Link>
                    </h3>
                    <ProtocolAgendaMetadata item={item} timeZone={snapshot.timeZone} />
                    {renderSection ? (
                      renderSection(item)
                    ) : (
                      <RichTextPreview content={item.note} includeNonTextBlocks />
                    )}
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="text-muted-foreground text-sm">{t(`${copy}.noItems`)}</p>
          )}
        </CardContent>
      </article>
    </Card>
  );
}
