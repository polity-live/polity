import type { ComponentProps } from 'react';

import { cn } from '@/features/shared/utils/utils';

export function TableText({ children, className, title, ...props }: ComponentProps<'span'>) {
  return (
    <span
      className={cn('block max-w-[min(32ch,40vw)] truncate', className)}
      title={title ?? (typeof children === 'string' ? children : undefined)}
      {...props}
    >
      {children}
    </span>
  );
}
