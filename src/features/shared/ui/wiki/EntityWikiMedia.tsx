import { useState } from 'react';
import { cn } from '@/features/shared/utils/utils';

import { wikiCover } from '@/features/shared/logic/wikiCover';
export { wikiCover };

export interface EntityWikiMediaProps {
  coverId?: string;
  imageUrl?: string | null;
  videoUrl?: string | null;
  alt: string;
  className?: string;
}

export function EntityWikiMedia({
  imageUrl,
  videoUrl,
  alt,
  className,
  coverId,
}: EntityWikiMediaProps) {
  const [failedImage, setFailedImage] = useState<string>();
  const [failedVideo, setFailedVideo] = useState<string>();
  const video = videoUrl && videoUrl !== failedVideo ? videoUrl : null;
  const image = imageUrl && imageUrl !== failedImage ? imageUrl : null;
  const src = image ?? (coverId ? wikiCover(coverId) : null);
  if (!src && !video) return null;

  return (
    <div className={cn('mb-8', className)}>
      {video ? (
        <video
          src={video}
          onError={() => setFailedVideo(video)}
          aria-label={alt}
          controls
          playsInline
          preload="metadata"
          className="bg-background mx-auto aspect-video w-full max-w-4xl rounded-[var(--ui-card-radius)] object-contain"
        />
      ) : (
        <img
          src={src ?? undefined}
          onError={image ? () => setFailedImage(image) : undefined}
          data-wiki-placeholder={!image || undefined}
          alt={image ? alt : ''}
          className="mx-auto h-40 w-full max-w-4xl rounded-[var(--ui-card-radius)] object-cover sm:h-48"
        />
      )}
    </div>
  );
}
