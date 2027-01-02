'use client';

import { RichTextPreview } from '@/features/shared/ui/rich-text/RichTextPreview';
import { richTextToPlainText } from '@/features/shared/logic/richText';
import { useCollectionPresentation } from '@/features/shared/ui/collections/CollectionScope';
import { EntityListRow } from '@/features/shared/ui/collections/EntityListRow';
import { CollectionActionsMenu } from '@/features/shared/ui/collections/CollectionCard';

import { ReactNode } from 'react';
import { Button } from '@/features/shared/ui/ui/button.tsx';
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/features/shared/ui/ui/card.tsx';
import { LinkSurface } from '@/features/shared/ui/navigation/LinkSurface.tsx';
import { ArrowRight } from 'lucide-react';
import { useTranslation } from '@/features/shared/hooks/use-translation.ts';
import { cn } from '@/features/shared/utils/utils.ts';
import {
  AgendaStatusBadge,
  AgendaTypeBadge,
  AgendaEntityBadge,
  AgendaElectionModeBadge,
} from './AgendaBadges';
import type { ElectionMode } from '@/features/elections/logic/electionMode';
import type { AgendaCardPerson } from '../logic/agendaUiHelpers';
import { AgendaPersonAttribution } from './AgendaPersonAttribution';

export type AgendaItemType = 'election' | 'vote' | 'speech' | 'discussion' | 'accreditation';
export type AgendaItemStatus = 'completed' | 'in-progress' | 'pending' | 'planned';

interface AgendaCardProps {
  id: string;
  title: string;
  description?: unknown;
  subtitle?: string;
  type: AgendaItemType;
  status: AgendaItemStatus;
  person?: AgendaCardPerson;
  detailsLink: string;
  detailsLabel?: string;
  footer?: ReactNode;
  className?: string;
  isActive?: boolean;
  actionButton?: ReactNode;
  dragHandle?: ReactNode;
  showMoveButton?: boolean;
  onMoveClick?: () => void;
  footerRight?: ReactNode;
  /** Related amendment — shown as a clickable tag linking to amendment wiki */
  amendment?: { id: string; title?: string | null } | null;
  /** Related election with role — shown as a clickable tag linking to group wiki */
  election?: {
    election_mode?: ElectionMode | null;
    seat_count?: number | null;
    role?: {
      title?: string | null;
      group?: { id: string; name?: string | null } | null;
    } | null;
  } | null;
}

export function AgendaCard({
  title,
  description,
  subtitle,
  type,
  status,
  person,
  detailsLink,
  footer,
  className,
  isActive = false,
  actionButton,
  dragHandle,
  showMoveButton = false,
  onMoveClick,
  footerRight,
  amendment,
  election,
}: AgendaCardProps) {
  const { t } = useTranslation();
  const compact = useCollectionPresentation()?.view === 'compact';
  const visualStatus = isActive ? 'active' : status;
  if (compact)
    return (
      <EntityListRow
        type={type === 'vote' || type === 'election' ? type : 'agenda'}
        typeLabel={t(`features.events.agenda.type${type[0].toUpperCase()}${type.slice(1)}`, type)}
        title={title}
        summary={richTextToPlainText(description) || subtitle}
        href={detailsLink}
        metadata={
          <>
            <AgendaStatusBadge status={visualStatus} />
            {footerRight}
          </>
        }
        actions={
          <>
            {dragHandle}
            {actionButton}
            {(footer || showMoveButton) && (
              <CollectionActionsMenu>
                {footer}
                {showMoveButton && (
                  <Button onClick={onMoveClick} data-action-id="collection.agenda.move">
                    {t('features.events.agenda.moveToEvent', 'Move')}
                  </Button>
                )}
              </CollectionActionsMenu>
            )}
          </>
        }
      />
    );
  const cardClassName = cn(
    'border-border/70 bg-card/75 w-full min-w-0 cursor-pointer overflow-hidden shadow-none transition-[border-color,background-color,box-shadow] hover:border-foreground/15 hover:bg-card hover:shadow-sm',
    isActive && 'border-primary/35 bg-primary/[0.035] ring-primary/10 ring-1',
    className
  );
  const cardContent = (
    <div className="relative z-10">
      <CardHeader className="px-4 pt-4 pb-3 sm:px-5">
        <div className="flex min-w-0 items-start justify-between gap-2">
          <div className="min-w-0 flex-1 space-y-1">
            <CardTitle className="text-base leading-snug font-semibold break-words sm:text-lg">
              {title}
            </CardTitle>
            {subtitle && <p className="text-muted-foreground text-sm">{subtitle}</p>}
            <div className="flex min-w-0 flex-wrap items-center gap-1.5 sm:gap-2">
              <AgendaTypeBadge type={type} />
              <AgendaStatusBadge status={visualStatus} />
              {amendment?.title && (
                <AgendaEntityBadge
                  label={amendment.title}
                  href={`/amendment/${amendment.id}`}
                  variant="amendment"
                />
              )}
              {election?.role?.group && (
                <AgendaEntityBadge
                  label={
                    election.role.title ??
                    election.role.group.name ??
                    t('features.events.agenda.role')
                  }
                  href={`/group/${election.role.group.id}`}
                  variant="role"
                />
              )}
              {election?.election_mode ? (
                <AgendaElectionModeBadge
                  electionMode={election.election_mode}
                  seatCount={election.seat_count}
                />
              ) : null}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2" data-link-interactive="true">
            {dragHandle}
            {showMoveButton && onMoveClick && (
              <Button
                data-action-id="agendas.card.move-event.open"
                data-action-kind="interaction"
                variant="outline"
                size="sm"
                onClick={e => {
                  e.preventDefault();
                  onMoveClick();
                }}
                aria-label={t('features.events.agenda.moveToEvent')}
                title={t('features.events.agenda.moveToEvent')}
              >
                <ArrowRight className="h-4 w-4" />
              </Button>
            )}
            {actionButton}
          </div>
        </div>
      </CardHeader>

      {richTextToPlainText(description) && (
        <CardContent className="px-4 pt-0 sm:px-5">
          <RichTextPreview
            className="text-muted-foreground line-clamp-3 leading-relaxed"
            content={description}
          />
        </CardContent>
      )}

      {(person || footer || footerRight) && (
        <CardFooter className="border-t border-[var(--ui-hairline)] px-4 py-2.5 sm:px-5">
          {footer || (
            <div
              className={cn(
                'flex w-full flex-wrap items-center gap-2',
                person ? 'justify-between' : 'justify-end'
              )}
            >
              {person ? <AgendaPersonAttribution person={person} /> : null}
              {footerRight ? <div className="flex items-center">{footerRight}</div> : null}
            </div>
          )}
        </CardFooter>
      )}
    </div>
  );

  return (
    <Card data-agenda-card={visualStatus} className={cardClassName}>
      <LinkSurface
        href={detailsLink}
        mode="overlay"
        label={t('common.accessibility.openAgendaItem', { title })}
      >
        {cardContent}
      </LinkSurface>
    </Card>
  );
}
