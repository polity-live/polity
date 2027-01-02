'use client';

import { BadgeControl } from '@/features/shared/ui/status';
import { useId, type ReactNode } from 'react';
import { GripHorizontal } from 'lucide-react';
import { translate as translateText } from '@/features/shared/hooks/use-translation';
import { Button } from '@/features/shared/ui/ui/button';
import { cn } from '@/features/shared/utils/utils';
import type { DecisionWidgetMoveKey } from '../hooks/useDecisionDashboardGridController';

interface DecisionWidgetFrameProps {
  title: string;
  count?: number;
  children: ReactNode;
  actions?: ReactNode;
  className?: string;
  onMove?: (key: DecisionWidgetMoveKey) => void;
}

export function DecisionWidgetFrame({
  title,
  count,
  children,
  actions,
  className,
  onMove,
}: DecisionWidgetFrameProps) {
  const headingId = useId();
  const moveLabel = translateText('features.decisionTerminal.moveWidget', {
    title,
    defaultValue: `Move ${title}`,
  });

  return (
    <section
      data-slot="decision-widget"
      aria-labelledby={headingId}
      className={cn(
        'bg-card flex h-full min-h-0 flex-col overflow-hidden rounded-md border shadow-sm',
        className
      )}
    >
      <div className="flex h-12 shrink-0 items-center gap-2 border-b px-3">
        <Button
          data-action-id="decision-terminal.widget.drag"
          type="button"
          variant="outline"
          size="icon"
          aria-label={moveLabel}
          aria-keyshortcuts={onMove ? 'ArrowUp ArrowDown ArrowLeft ArrowRight' : undefined}
          onKeyDown={event => {
            if (!onMove || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
            const { key } = event;
            if (
              key === 'ArrowUp' ||
              key === 'ArrowDown' ||
              key === 'ArrowLeft' ||
              key === 'ArrowRight'
            ) {
              event.preventDefault();
              onMove(key);
            }
          }}
          tooltip={moveLabel}
          className="decision-widget-drag-handle text-muted-foreground hover:text-foreground h-7 w-7 shrink-0 cursor-grab touch-none active:cursor-grabbing"
          data-testid="decision-widget-drag-handle"
          data-swipe-lock
        >
          <GripHorizontal className="h-4 w-4" />
        </Button>
        <h3 id={headingId} className="min-w-0 flex-1 truncate text-base font-semibold">
          {title}
        </h3>
        {actions}
        {typeof count === 'number' ? (
          <BadgeControl variant="secondary" size="tiny" shape="rounded">
            {Math.round(count)}
          </BadgeControl>
        ) : null}
      </div>
      <div className="decision-widget-content min-h-0 flex-1 overflow-hidden">{children}</div>
    </section>
  );
}
