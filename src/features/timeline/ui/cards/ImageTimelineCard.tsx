'use client';

import { useRef, useState } from 'react';
import { featureThemeClassName } from '@/features/shared/theme';
import { BadgeControl } from '@/features/shared/ui/status';
import { ScrollableDialogContent } from '@/features/shared/ui/dialog';
import { Image as ImageIcon, MapPin, User, Heart, MessageSquare } from 'lucide-react';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { Dialog, DialogHeader, DialogTitle } from '@/features/shared/ui/ui/dialog';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/features/shared/ui/ui/tooltip';
import { ShareButton } from '@/features/shared/ui/action-buttons/ShareButton.tsx';
import { TimelineCardBase, TimelineCardContent, TimelineCardActions } from './TimelineCardBase';

export interface ImageTimelineCardProps {
  image: {
    id: string;
    imageUrl: string;
    caption?: string;
    location?: string;
    likes?: number;
    comments?: number;
    authorName?: string;
    authorAvatar?: string;
    sourceType?: 'user' | 'group' | 'event' | 'amendment' | 'blog' | 'statement';
    sourceName?: string;
    sourceId?: string;
    isLiked?: boolean;
  };
  onLike?: () => void;
  onComment?: () => void;
  onShare?: () => void;
  onImageClick?: () => void;
  href?: string;
  className?: string;
}

/**
 * Format count for display
 */
export function formatCount(count: number): string {
  if (count >= 1000) {
    return `${(count / 1000).toFixed(1)}K`;
  }
  return count.toString();
}

/**
 * Get source type label
 */
const SOURCE_LABEL_KEYS: Record<string, string> = {
  user: 'features.timeline.imageSources.user',
  group: 'features.timeline.imageSources.group',
  event: 'features.timeline.imageSources.event',
  amendment: 'features.timeline.imageSources.amendment',
  blog: 'features.timeline.imageSources.blog',
  statement: 'features.timeline.imageSources.statement',
};

/**
 * ImageTimelineCard - The Snapshot card
 *
 * Displays an image with:
 * - Full image filling the card
 * - Gradient overlay with caption
 * - Location tag (if available)
 * - Author info
 * - Like and comment counts
 * - Actions: Like, Comment, Share
 */
export function ImageTimelineCard({
  image,
  onImageClick,
  href,
  className,
}: ImageTimelineCardProps) {
  const { t } = useTranslation();
  const [previewOpen, setPreviewOpen] = useState(false);
  const previewTrigger = useRef<HTMLDivElement>(null);
  const openPreview = onImageClick ?? (() => setPreviewOpen(true));
  const imageLabel = image.caption || t('common.entities.image');
  const sourceHref =
    href ??
    (image.sourceType && image.sourceId ? `/${image.sourceType}/${image.sourceId}` : undefined);

  return (
    <TimelineCardBase contentType="image" className={className} href={sourceHref}>
      {/* Image Container */}
      <div
        ref={previewTrigger}
        data-action-id="timeline.image.preview.open"
        data-action-kind="interaction"
        role="button"
        aria-haspopup={onImageClick ? undefined : 'dialog'}
        tabIndex={0}
        className="group relative shrink-0 cursor-pointer"
        data-timeline-card-media
        onClick={openPreview}
        onKeyDown={event => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            openPreview();
          }
        }}
      >
        <img
          src={image.imageUrl}
          alt={imageLabel}
          className="w-full object-cover"
          loading="lazy"
          style={{ minHeight: '200px', maxHeight: '400px' }}
        />

        {/* Gradient Overlay with Caption */}
        <div className={featureThemeClassName('timelineImageTimelineCardContrastGradientSurface')}>
          {image.caption && (
            <div className="mb-2 flex items-start gap-2">
              <ImageIcon
                className={featureThemeClassName('timelineImageTimelineCardContrastIcon')}
              />
              <p className={featureThemeClassName('timelineImageTimelineCardContrastText')}>
                {image.caption}
              </p>
            </div>
          )}

          {image.location && (
            <div className={featureThemeClassName('timelineImageTimelineCardContrastTextAlpha')}>
              <MapPin className="h-3 w-3" />
              <span>{image.location}</span>
            </div>
          )}
        </div>

        {/* Source Badge */}
        {image.sourceType && (
          <BadgeControl
            variant="outline"
            className={featureThemeClassName('timelineImageTimelineCardNeutralContrastBackground')}
          >
            {SOURCE_LABEL_KEYS[image.sourceType]
              ? t(SOURCE_LABEL_KEYS[image.sourceType])
              : image.sourceType}
          </BadgeControl>
        )}
      </div>

      <TimelineCardContent>
        <div className="mt-auto space-y-3">
          {/* Author Info */}
          {(image.authorName || image.sourceName) && (
            <div className="flex items-center gap-2">
              {image.authorAvatar ? (
                <img
                  src={image.authorAvatar}
                  alt={image.authorName}
                  className="h-5 w-5 rounded-md object-cover"
                />
              ) : (
                <div className="bg-muted flex h-5 w-5 items-center justify-center rounded-md">
                  <User className="h-3 w-3" />
                </div>
              )}
              <span className="text-muted-foreground text-xs">
                {t('features.timeline.cards.postedBy')} {image.authorName || image.sourceName}
              </span>
            </div>
          )}

          {/* Stats Bar with Tooltips */}
          <div className="text-muted-foreground flex items-center gap-3 text-xs">
            {image.likes !== undefined && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="flex cursor-help items-center gap-1">
                    <Heart className="h-3.5 w-3.5" />
                    {formatCount(image.likes)}
                  </span>
                </TooltipTrigger>
                <TooltipContent>
                  <p>
                    {image.likes} {t('features.timeline.cards.likes')}
                  </p>
                </TooltipContent>
              </Tooltip>
            )}
            {image.comments !== undefined && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="flex cursor-help items-center gap-1">
                    <MessageSquare className="h-3.5 w-3.5" />
                    {formatCount(image.comments)}
                  </span>
                </TooltipTrigger>
                <TooltipContent>
                  <p>
                    {image.comments} {t('features.timeline.cards.comments')}
                  </p>
                </TooltipContent>
              </Tooltip>
            )}
          </div>
        </div>
      </TimelineCardContent>

      <TimelineCardActions>
        <div onClick={e => e.preventDefault()}>
          <ShareButton
            data-action-id="timeline.image.share"
            url={sourceHref || `/image/${image.id}`}
            title={image.caption || t('features.timeline.contentTypes.image')}
            description={image.location || ''}
            variant="outline"
            size="sm"
          />
        </div>
      </TimelineCardActions>

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <ScrollableDialogContent
          className="max-w-3xl"
          aria-describedby={undefined}
          onCloseAutoFocus={event => {
            event.preventDefault();
            previewTrigger.current?.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle>{imageLabel}</DialogTitle>
          </DialogHeader>
          <img
            src={image.imageUrl}
            alt={imageLabel}
            className="max-h-[70dvh] w-full object-contain"
          />
        </ScrollableDialogContent>
      </Dialog>
    </TimelineCardBase>
  );
}
