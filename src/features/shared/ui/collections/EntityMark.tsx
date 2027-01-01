import { getEntityIcon } from '@/features/shared/logic/entityIcons';
import { cn } from '@/features/shared/utils/utils';

/** A decorative mark. The adjacent label remains the accessible name. */
export function EntityMark({
  type,
  className,
  compact = false,
  day,
}: {
  type: string;
  className?: string;
  compact?: boolean;
  day?: string | number;
}) {
  const Icon = getEntityIcon(type);
  return (
    <span
      aria-hidden="true"
      data-entity-mark={type}
      data-search-type-dot={compact ? type : undefined}
      className={cn('inline-grid size-8 shrink-0 place-items-center', className)}
    >
      {type === 'event' && day ? (
        <span className="mt-1 text-sm font-bold tabular-nums">{day}</span>
      ) : (
        <Icon className="size-[58%]" strokeWidth={2} />
      )}
    </span>
  );
}
