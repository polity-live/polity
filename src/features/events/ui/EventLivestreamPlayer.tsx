import { ExternalLink } from 'lucide-react';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { Button } from '@/features/shared/ui/ui/button';
import { cn } from '@/features/shared/utils/utils';
import { resolveEventStreamSource } from '../logic/eventStreamUrl';

interface EventLivestreamPlayerProps {
  streamUrl?: string | null;
  title?: string;
  containerClassName?: string;
}

export function EventLivestreamPlayer({
  streamUrl,
  title,
  containerClassName,
}: EventLivestreamPlayerProps) {
  const { t } = useTranslation();
  const parentHostname = typeof window === 'undefined' ? '' : window.location.hostname;
  const source = resolveEventStreamSource(streamUrl, parentHostname);
  if (!source) return null;

  return (
    <div
      className={cn(
        'flex flex-col gap-3 rounded-lg',
        source.provider === 'external' && 'bg-muted/50 items-center p-6 text-center',
        containerClassName
      )}
    >
      {source.provider === 'external' ? (
        <p className="text-muted-foreground text-sm">
          {t('features.events.stream.externalStreamDescription')}
        </p>
      ) : (
        <div className="aspect-video overflow-hidden rounded-lg">
          <iframe
            className="h-full w-full"
            src={source.embedUrl}
            title={title ?? t('features.events.stream.liveStream')}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; fullscreen; gyroscope; picture-in-picture; web-share"
            allowFullScreen
          />
        </div>
      )}
      <Button
        asChild
        variant="outline"
        className={cn('min-h-11', source.provider !== 'external' && 'self-start')}
        data-action-id="events.livestream.open-external.wrapper"
      >
        <a
          data-action-id="events.livestream.open-external"
          href={source.externalUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          <ExternalLink className="h-4 w-4" />
          {t('features.events.stream.openStream')}
        </a>
      </Button>
    </div>
  );
}
