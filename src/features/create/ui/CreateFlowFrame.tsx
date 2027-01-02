import type { ReactNode } from 'react';

import { cn } from '@/features/shared/utils/utils';
import { WorkspaceHeader } from '@/features/shared/ui/layout/WorkspaceHeader';

interface CreateFlowFrameProps {
  title: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  isCarouselLayout: boolean;
}

export function CreateFlowFrame({
  title,
  action,
  children,
  isCarouselLayout,
}: CreateFlowFrameProps) {
  return (
    <section
      className={cn(
        'w-full py-4',
        isCarouselLayout ? 'flex min-h-0 flex-1 flex-col' : 'space-y-2 sm:py-6'
      )}
      data-testid="create-flow-frame"
    >
      <WorkspaceHeader title={title} actions={action} className="shrink-0" />

      <div className={cn('min-w-0', isCarouselLayout ? 'flex min-h-0 flex-1 flex-col pt-1' : '')}>
        {children}
      </div>
    </section>
  );
}
