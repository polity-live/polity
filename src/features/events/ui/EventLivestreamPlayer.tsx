import { ExternalLink } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { getMotionPreset } from '@/features/shared/theme';
import { buttonVariants } from '@/features/shared/ui/ui/button';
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
  const containerRef = useRef<HTMLDivElement>(null);
  const [availableWidth, setAvailableWidth] = useState<number | null>(null);
  const parentHostname = availableWidth === null ? '' : window.location.hostname;
  const resolvedSource = resolveEventStreamSource(streamUrl, parentHostname);
  const hasStream = resolvedSource !== null;

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!hasStream || !container) return;

    const measure = () => {
      // The computed width keeps fractional pixels and excludes the dialog's zoom animation.
      const width = Number.parseFloat(window.getComputedStyle(container).width);
      setAvailableWidth(Number.isFinite(width) ? width : container.clientWidth);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    return () => observer.disconnect();
  }, [hasStream]);

  if (!resolvedSource) return null;
  const minimumWidth = resolvedSource.provider === 'twitch' ? 400 : 200;
  const source =
    availableWidth !== null && availableWidth >= minimumWidth
      ? resolvedSource
      : { provider: 'external' as const, externalUrl: resolvedSource.externalUrl };

  return (
    <div
      ref={containerRef}
      className={cn(
        'flex flex-col gap-3 rounded-lg',
        source.provider === 'external' && 'bg-muted/50 items-center p-6 text-center',
        containerClassName
      )}
    >
      {source.provider !== 'external' ? (
        <div
          className={cn(
            'relative aspect-video overflow-hidden rounded-lg',
            source.provider === 'twitch' ? 'min-h-[300px]' : 'min-h-[200px]'
          )}
        >
          <iframe
            className="absolute inset-0 size-full"
            src={source.embedUrl}
            title={title ?? t('features.events.stream.liveStream')}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; fullscreen; gyroscope; picture-in-picture; web-share"
            allowFullScreen
          />
        </div>
      ) : (
        <p className="text-muted-foreground text-sm">
          {resolvedSource.provider === 'external'
            ? t('features.events.stream.externalStreamDescription')
            : t('features.events.stream.narrowStreamDescription')}
        </p>
      )}
      <a
        data-action-id="events.livestream.open-external"
        href={source.externalUrl}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(
          buttonVariants({ variant: 'outline' }),
          getMotionPreset('colors'),
          getMotionPreset('press'),
          getMotionPreset('iconNudge'),
          'min-h-11',
          source.provider !== 'external' && 'self-start'
        )}
      >
        <ExternalLink className="h-4 w-4" />
        {t('features.events.stream.openStream')}
      </a>
    </div>
  );
}
