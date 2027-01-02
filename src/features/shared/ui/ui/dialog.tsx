'use client';

import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { XIcon } from 'lucide-react';

import { cn } from '@/features/shared/utils/utils.ts';
import { translate as translateText } from '@/features/shared/hooks/use-translation';
import { useOverlayPortalBoundary } from './overlay-portal-boundary';

function Dialog({ ...props }: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />;
}

function DialogTrigger({ ...props }: React.ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />;
}

function DialogPortal({ ...props }: React.ComponentProps<typeof DialogPrimitive.Portal>) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />;
}

function DialogClose({ ...props }: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />;
}

function DialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  const { contained } = useOverlayPortalBoundary();
  return (
    <DialogPrimitive.Overlay
      data-slot="dialog-overlay"
      className={cn(
        'data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 inset-0 z-50 bg-black/45 backdrop-blur-[2px] duration-[var(--motion-duration-base)]',
        contained ? 'absolute' : 'fixed',
        className
      )}
      {...props}
    />
  );
}

const desktopWidths = {
  short: 'sm:max-w-[30rem]',
  form: 'sm:max-w-[38rem]',
  selection: 'sm:max-w-[50rem]',
  editor: 'sm:max-w-[58rem]',
  preview: 'sm:max-w-[70rem]',
} as const;

function DialogContent({
  desktopSize,
  className,
  children,
  presentation = 'adaptive',
  showCloseButton = true,
  showOverlay = true,
  overlayClassName,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  desktopSize?: keyof typeof desktopWidths;
  presentation?: 'adaptive' | 'centered' | 'fullscreen';
  showCloseButton?: boolean;
  showOverlay?: boolean;
  overlayClassName?: string;
}) {
  const { container, contained } = useOverlayPortalBoundary();
  return (
    <DialogPortal data-slot="dialog-portal" container={container ?? undefined}>
      {showOverlay ? <DialogOverlay className={overlayClassName} /> : null}
      <DialogPrimitive.Content
        data-slot="dialog-content"
        data-desktop-size={desktopSize}
        data-presentation={contained || !showOverlay ? 'contained' : presentation}
        className={cn(
          'bg-card text-card-foreground data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 fixed top-[50%] left-[50%] z-50 grid max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg translate-x-[-50%] translate-y-[-50%] gap-4 overflow-auto overscroll-contain rounded-lg border p-6 shadow-[var(--shadow-floating)] duration-[var(--motion-duration-slow)]',
          desktopSize && desktopWidths[desktopSize],
          contained && 'absolute max-h-[min(calc(100%_-_2rem),calc(100dvh_-_2rem))]',
          className
        )}
        {...props}
      >
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close
            data-slot="dialog-close"
            className="ring-offset-background focus:ring-ring data-[state=open]:bg-accent data-[state=open]:text-muted-foreground absolute top-4 right-4 z-20 rounded-xs opacity-70 transition-opacity duration-[var(--motion-duration-fast)] hover:opacity-100 focus:ring-2 focus:ring-offset-2 focus:outline-hidden disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4"
          >
            <XIcon />
            <span className="sr-only">{translateText('generated.inline.1131_close_bbfa773e')}</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPortal>
  );
}

interface DialogSectionProps extends React.ComponentProps<'div'> {
  separator?: boolean;
  sticky?: boolean;
  surface?: 'default' | 'background';
}

function DialogHeader({
  className,
  separator = false,
  surface = 'default',
  ...props
}: DialogSectionProps) {
  return (
    <div
      data-slot="dialog-header"
      className={cn(
        'flex flex-col gap-2 text-center sm:text-left',
        separator && 'border-b',
        surface === 'background' && 'bg-background',
        className
      )}
      {...props}
    />
  );
}

function DialogFooter({
  className,
  separator = false,
  sticky = false,
  surface = 'default',
  ...props
}: DialogSectionProps) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        'flex flex-col-reverse gap-2 sm:flex-row sm:justify-end',
        separator && 'border-t',
        sticky && 'sticky bottom-0',
        surface === 'background' && 'bg-background',
        className
      )}
      {...props}
    />
  );
}

function DialogTitle({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn('text-lg leading-none font-semibold', className)}
      {...props}
    />
  );
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn('text-muted-foreground text-sm', className)}
      {...props}
    />
  );
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
};
