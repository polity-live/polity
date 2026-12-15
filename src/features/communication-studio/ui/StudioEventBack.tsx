import { ArrowLeft } from 'lucide-react';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { ToolbarButton } from '@/features/shared/ui/layout';
import { SmartLink } from '@/features/shared/ui/navigation/SmartLink';

const eventBackActionId = 'communication-studio.event.navigate.back';

export function StudioEventBack({
  eventId,
  compact = false,
}: {
  eventId: string;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const label = t('features.events.backToEvent');

  const link = (
    <SmartLink
      href={`/event/${encodeURIComponent(eventId)}`}
      className={compact ? undefined : 'inline-flex items-center gap-2 text-sm hover:underline'}
      aria-label={label}
      data-action-id="communication-studio.event.navigate.back"
    >
      <ArrowLeft className="size-4" aria-hidden="true" />
      {!compact && label}
    </SmartLink>
  );
  return compact ? (
    <ToolbarButton asChild tooltip={label} data-action-id={eventBackActionId}>
      {link}
    </ToolbarButton>
  ) : (
    link
  );
}
