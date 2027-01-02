import { Children, useEffect, useRef } from 'react';
import type {
  ComponentPropsWithoutRef,
  ComponentType,
  CSSProperties,
  HTMLAttributes,
  ReactNode,
  Ref,
} from 'react';

import { Card, CardContent } from '@/features/shared/ui/ui/card';
import { MotionGroup, MotionItem } from '@/features/shared/motion';
import { cn } from '@/features/shared/utils/utils';

type IconComponent = ComponentType<{ className?: string }>;

interface FeedSplitLayoutProps extends HTMLAttributes<HTMLDivElement> {
  style?: CSSProperties;
  ref?: Ref<HTMLDivElement>;
}

export function FeedSplitLayout({ className, style, ...props }: FeedSplitLayoutProps) {
  return (
    <div
      data-slot="feed-split-layout"
      style={style}
      className={cn(
        'flex min-h-0 flex-col gap-4 md:grid md:grid-cols-3 md:[grid-template-rows:minmax(0,1fr)]',
        className
      )}
      {...props}
    />
  );
}

function FeedPanel({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <Card
      surface="canvas"
      data-slot="feed-panel"
      className={cn('flex min-h-0 flex-col overflow-hidden', className)}
      {...props}
    />
  );
}

function FeedToolbar({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  const toolbar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = toolbar.current;
    if (!node) return;
    let top = 0;
    let frame = 0;
    const update = () => {
      frame = 0;
      const pinned = window.scrollY > 0 && node.getBoundingClientRect().top <= top;
      if (pinned !== node.hasAttribute('data-pinned')) node.toggleAttribute('data-pinned', pinned);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const measure = () => {
      const style = getComputedStyle(node);
      top = style.position === 'sticky' ? parseFloat(style.top) + 0.5 : -Infinity;
      onScroll();
    };
    const observer =
      typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure);
    observer?.observe(node);
    measure();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', measure);
      cancelAnimationFrame(frame);
    };
  }, []);
  return (
    <div
      data-slot="feed-toolbar"
      ref={toolbar}
      className={cn(
        'bg-background/95 supports-[backdrop-filter]:bg-background/60 sticky top-0 z-10 mb-4 pb-2 backdrop-blur',
        className
      )}
      {...props}
    />
  );
}

type FeedListProps = Omit<ComponentPropsWithoutRef<typeof MotionGroup>, 'children'> & {
  children?: ReactNode;
};

function FeedList({ className, children, ...props }: FeedListProps) {
  return (
    <MotionGroup data-slot="feed-list" className={cn('space-y-3', className)} {...props}>
      {Children.map(children, (child, index) => (
        <MotionItem key={index}>{child}</MotionItem>
      ))}
    </MotionGroup>
  );
}

interface FeedStatePanelProps {
  icon?: IconComponent;
  title?: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  className?: string;
  contentClassName?: string;
}

function FeedStatePanel({
  icon: Icon,
  title,
  description,
  children,
  className,
  contentClassName,
}: FeedStatePanelProps) {
  return (
    <Card surface="canvas" data-slot="feed-state-panel" className={className}>
      <CardContent
        className={cn(
          'flex flex-col items-center justify-center py-12 text-center',
          contentClassName
        )}
      >
        {Icon ? <Icon className="text-muted-foreground mb-4 h-12 w-12" /> : null}
        {title ? <p className="text-lg font-semibold">{title}</p> : null}
        {description ? <p className="text-muted-foreground text-sm">{description}</p> : null}
        {children}
      </CardContent>
    </Card>
  );
}

export { FeedList, FeedPanel, FeedStatePanel, FeedToolbar };
