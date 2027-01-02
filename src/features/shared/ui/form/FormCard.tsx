import { useEffect, useId, useRef, type ReactNode } from 'react';

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/features/shared/ui/ui/card';
import { cn } from '@/features/shared/utils/utils';

interface FormCardProps {
  title: ReactNode;
  description?: ReactNode;
  focusTitle?: boolean;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
  contentClassName?: string;
  pageClassName?: string;
}

export function FormCard({
  title,
  description,
  focusTitle = false,
  icon,
  children,
  className,
  contentClassName,
  pageClassName,
}: FormCardProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const descriptionId = useId();

  useEffect(() => {
    if (focusTitle) headingRef.current?.focus();
  }, [focusTitle]);

  return (
    <div
      className={cn(
        'flex min-h-[calc(100dvh-var(--app-shell-mobile-top-offset,0rem)-var(--app-shell-mobile-bottom-offset,0rem))] items-center justify-center px-5 py-5 sm:px-6 sm:py-8',
        pageClassName
      )}
    >
      <Card surface="canvas" data-ui-page="access" className={cn('w-full max-w-md', className)}>
        <CardHeader className="mb-3 text-left sm:mb-5">
          {icon ? (
            <div className="mb-2 flex justify-start [&>svg]:size-9 sm:[&>svg]:size-10">{icon}</div>
          ) : null}
          <CardTitle
            ref={headingRef}
            tabIndex={focusTitle ? -1 : undefined}
            aria-describedby={focusTitle && description ? descriptionId : undefined}
            className="text-3xl font-bold tracking-tight sm:text-4xl"
          >
            {title}
          </CardTitle>
          {description ? (
            <CardDescription id={focusTitle ? descriptionId : undefined}>
              {description}
            </CardDescription>
          ) : null}
        </CardHeader>
        <CardContent className={contentClassName}>{children}</CardContent>
      </Card>
    </div>
  );
}
