import type { ReactNode } from 'react';
import { EntityMark } from './EntityMark';
import { SmartLink } from '../navigation/SmartLink';
import { Button } from '../ui/button';
import { useTranslation } from '@/features/shared/hooks/use-translation';

export interface EntityListRowProps {
  type: string;
  typeLabel?: string;
  title: string;
  summary?: ReactNode;
  metadata?: ReactNode;
  href?: string;
  onOpen?: () => void;
  actions?: ReactNode;
  actionId?: string;
}

export function EntityListRow({
  type,
  typeLabel,
  title,
  summary,
  metadata,
  href,
  onOpen,
  actions,
  actionId,
}: EntityListRowProps) {
  const { t } = useTranslation();
  const content = (
    <>
      <span className="block truncate text-base font-semibold tracking-tight">{title}</span>
      {summary && (
        <span className="text-muted-foreground mt-0.5 block truncate text-sm">{summary}</span>
      )}
    </>
  );
  const className =
    'focus-visible:ring-ring block min-w-0 rounded-sm text-left outline-none focus-visible:ring-2';
  return (
    <div
      data-workspace-row
      className="hover:bg-muted/40 flex min-h-16 min-w-0 items-center gap-3 rounded-[var(--ui-field-radius)] px-2 py-3"
    >
      <span className="text-muted-foreground flex shrink-0 items-center gap-2 text-xs sm:w-28">
        <EntityMark type={type} compact />
        <span className="sr-only sm:not-sr-only sm:truncate">
          {typeLabel ?? t(`common.entities.${type}`)}
        </span>
      </span>
      <div className="min-w-0 flex-1">
        {onOpen ? (
          <Button
            type="button"
            variant="ghost"
            className={`${className} block h-auto px-0 font-normal`}
            onClick={onOpen}
            data-action-id={actionId ?? 'collection.entity.open'}
          >
            {content}
          </Button>
        ) : href ? (
          <SmartLink
            href={href}
            className={className}
            data-workspace-open
            data-action-id={actionId ?? 'collection.entity.open'}
          >
            {content}
          </SmartLink>
        ) : (
          <div className={className}>{content}</div>
        )}
        {metadata && (
          <div className="text-muted-foreground flex min-w-0 items-center gap-2 overflow-hidden text-xs whitespace-nowrap">
            {metadata}
          </div>
        )}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
    </div>
  );
}
