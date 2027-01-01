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
        'bg-background flex min-h-dvh items-center justify-center px-6 py-10',
        pageClassName
      )}
    >
      <Card surface="canvas" data-ui-page="access" className={cn('w-full max-w-md', className)}>
        <CardHeader className="mb-7 text-left">
          {icon ? <div className="mb-4 flex justify-start">{icon}</div> : null}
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
