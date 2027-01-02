'use client';
import type { ReactNode } from 'react';

import { Avatar, AvatarFallback, AvatarImage } from '@/features/shared/ui/ui/avatar';
import { Badge } from '@/features/shared/ui/ui/badge';
import { getEntityIcon } from '@/features/shared/logic/entityCardHelpers';
import {
  getTypeaheadEntityLabel,
  type TypeaheadItem,
} from '@/features/shared/logic/typeaheadHelpers';
import { translate as translateText } from '@/features/shared/hooks/use-translation';
import {
  getEntityToneClasses,
  isPrimaryEntityTone,
  type EntityTone,
} from '@/features/shared/theme';
import { cn } from '@/features/shared/utils/utils';
import { Hash, X } from 'lucide-react';
import { getHashtagGradient } from '@/features/shared/logic/hashtagHelpers';
import { LinkSurface } from '@/features/shared/ui/navigation/LinkSurface.tsx';
import { isPlainLeftClick } from '@/features/shared/ui/navigation/SmartLink.tsx';

interface TypeaheadSelectedCardProps {
  item: TypeaheadItem;
  variant: 'compact' | 'stacked';
  onRemove?: () => void;
  action?: ReactNode;
  children?: ReactNode;
  badgeLabel?: ReactNode;
  className?: string;
  onClick?: (event: React.MouseEvent) => void;
  disabled?: boolean;
}

export function TypeaheadSelectedCard({
  item,
  variant,
  onRemove,
  action,
  children,
  badgeLabel,
  className,
  onClick,
  disabled = false,
}: TypeaheadSelectedCardProps) {
  const Icon = getEntityIcon(item.entityType);
  const entityType = item.entityType as EntityTone;
  const toneClasses = getEntityToneClasses(entityType);
  const primaryToneClasses = isPrimaryEntityTone(entityType)
    ? getEntityToneClasses(entityType)
    : null;
  const entitySurfaceClassName = 'bg-card border-[var(--ui-hairline)]';
  const entityIconClassName = primaryToneClasses?.base ?? toneClasses.text;
  const isCompact = variant === 'compact';
  const detailMetadata = item.metadata?.filter(Boolean).slice(0, isCompact ? 1 : 3) ?? [];
  const detailHashtags = item.hashtags?.slice(0, isCompact ? 1 : 3) ?? [];

  const handleContainerClick = (event: React.MouseEvent) => {
    if (disabled) {
      return;
    }

    if (onClick && isPlainLeftClick(event)) {
      event.preventDefault();
      onClick(event);
    }
  };

  const handleContainerKeyDown = (event: React.KeyboardEvent) => {
    if (disabled || !onClick || (event.key !== 'Enter' && event.key !== ' ')) return;
    event.preventDefault();
    onClick(event as unknown as React.MouseEvent);
  };

  const content = (
    <div className="flex items-start gap-3">
      <Avatar
        data-entity-mark={item.entityType}
        className={cn('ring-border/60 shrink-0 ring-1', isCompact ? 'h-8 w-8' : 'h-10 w-10')}
      >
        <AvatarImage src={item.avatar ?? undefined} alt="" />
        <AvatarFallback className={cn('text-xs', toneClasses.badge)}>
          <Icon
            data-slot="typeahead-entity-icon"
            className={cn(isCompact ? 'h-4 w-4' : 'h-5 w-5', entityIconClassName)}
          />
        </AvatarFallback>
      </Avatar>

      <div className="min-w-0 flex-1">
        <div className={cn('flex items-start gap-2', action && 'flex-wrap sm:flex-nowrap')}>
          <div className={cn('min-w-0 flex-1', action && 'basis-full sm:basis-0')}>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  'font-medium [overflow-wrap:anywhere] whitespace-normal',
                  isCompact ? 'text-sm' : 'text-base'
                )}
              >
                {item.label}
              </span>
              <Badge
                variant="outline"
                data-slot="typeahead-entity-badge"
                className={cn('text-[10px]', toneClasses.badge)}
              >
                {badgeLabel ?? getTypeaheadEntityLabel(item.entityType)}
              </Badge>
            </div>
            {item.secondaryLabel ? (
              <p className="text-muted-foreground mt-0.5 text-xs [overflow-wrap:anywhere] whitespace-normal">
                {item.secondaryLabel}
              </p>
            ) : null}
          </div>
          {action ? <div className="relative z-10 ml-auto shrink-0">{action}</div> : null}
          {disabled || !onRemove ? null : (
            <button
              data-action-id="shared.typeahead-selected-card.activate.button"
              type="button"
              onClick={e => {
                e.preventDefault();
                e.stopPropagation();
                onRemove();
              }}
              className="hover:bg-destructive/10 hover:text-destructive relative z-10 rounded-md p-1.5 transition-colors"
              aria-label={translateText('features.search.removeItem', { label: item.label })}
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {!isCompact && item.description ? (
          <p className="text-muted-foreground mt-2 line-clamp-2 text-sm">{item.description}</p>
        ) : null}

        {!isCompact && (detailMetadata.length > 0 || detailHashtags.length > 0) ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {detailMetadata.map(metadata => (
              <Badge
                key={metadata}
                variant="secondary"
                data-slot="typeahead-metadata-badge"
                className={cn('text-[11px]', toneClasses.tableTag)}
              >
                {metadata}
              </Badge>
            ))}
            {detailHashtags.map(tag => (
              <Badge
                key={tag}
                variant="secondary"
                className={cn('text-[11px]', getHashtagGradient(tag))}
              >
                <Hash className="mr-1 h-2.5 w-2.5" />
                {tag}
              </Badge>
            ))}
          </div>
        ) : null}
        {children ? <div className="mt-3">{children}</div> : null}
      </div>
    </div>
  );

  const surfaceClassName = cn(
    'entity-search-card-no-spotlight relative block overflow-hidden rounded-xl border shadow-sm transition-[border-color,box-shadow,transform] duration-[var(--motion-duration-base)]',
    item.url &&
      !disabled &&
      'civic-motion-hover-lift civic-motion-press hover:border-foreground/20',
    disabled && 'cursor-not-allowed',
    entitySurfaceClassName,
    isCompact ? 'px-3 py-2' : 'px-4 py-3',
    className
  );

  if (item.url && !disabled) {
    return (
      <LinkSurface
        href={item.url}
        mode="overlay"
        resetScroll={false}
        data-slot="typeahead-selected"
        label={item.label}
        containerClassName={surfaceClassName}
        onClick={handleContainerClick}
      >
        {content}
      </LinkSurface>
    );
  }

  return (
    <div
      data-slot="typeahead-selected"
      role={onClick ? 'button' : undefined}
      tabIndex={onClick && !disabled ? 0 : undefined}
      onClick={onClick ? handleContainerClick : undefined}
      onKeyDown={onClick ? handleContainerKeyDown : undefined}
      className={surfaceClassName}
    >
      {content}
    </div>
  );
}
