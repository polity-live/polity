import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { Check, Loader2 } from 'lucide-react';

import { cn } from '@/features/shared/utils/utils.ts';
import { getMotionPreset } from '@/features/shared/theme';
import type { KeyboardShortcutDefinition } from '@/features/shared/keyboard/keyboard-shortcut';
import { Tooltip, TooltipContent, TooltipTrigger } from './tooltip';

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[var(--ui-button-radius)] text-sm font-semibold disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 outline-none focus-visible:border-ring focus-visible:ring-ring/45 focus-visible:ring-[3px] aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive",
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground shadow-sm hover:bg-primary/90',
        destructive:
          'bg-destructive text-destructive-foreground shadow-sm hover:bg-destructive/90 focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40',
        outline:
          'border border-border bg-card shadow-sm hover:bg-accent hover:text-accent-foreground dark:bg-input/30 dark:border-input dark:hover:bg-input/50',
        secondary: 'bg-secondary text-secondary-foreground shadow-sm hover:bg-secondary/80',
        ghost: 'hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent/50',
        link: 'text-primary underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-9 px-4 py-2 has-[>svg]:px-3',
        sm: 'h-8 rounded-[var(--ui-field-radius)] gap-1.5 px-3 has-[>svg]:px-2.5',
        lg: 'h-11 rounded-[var(--ui-button-radius)] px-6 has-[>svg]:px-4',
        icon: 'size-9',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

type ButtonProps = React.ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
    loading?: boolean;
    loadingLabel?: React.ReactNode;
    successState?: boolean;
    successLabel?: React.ReactNode;
    tooltip?: React.ReactNode;
    tooltipShortcut?: KeyboardShortcutDefinition;
    tooltipVariant?: 'compact' | 'rich';
    presentation?:
      'default' | 'transparentGhost' | 'success' | 'monoCompact' | 'mutedTiny' | 'floatingShadow';
  };

const buttonPresentationClasses: Record<NonNullable<ButtonProps['presentation']>, string> = {
  default: '',
  transparentGhost: 'h-auto p-0 hover:bg-transparent',
  success: 'bg-success text-success-foreground hover:bg-success/90',
  monoCompact: 'font-mono text-xs',
  mutedTiny: 'text-muted-foreground text-xs',
  floatingShadow: 'shadow-[var(--shadow-floating)]',
};

function hasTextContent(node: React.ReactNode): boolean {
  if (typeof node === 'string' || typeof node === 'number') return true;
  if (Array.isArray(node)) return node.some(hasTextContent);
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return hasTextContent(node.props.children);
  }
  return false;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant,
      size,
      asChild = false,
      loading = false,
      loadingLabel,
      successState = false,
      successLabel,
      disabled,
      title,
      tooltip,
      tooltipShortcut,
      tooltipVariant,
      children,
      presentation = 'default',
      ...props
    },
    ref
  ) => {
    const Comp = asChild ? Slot : 'button';
    const showStatus = !asChild && (loading || successState);
    const isDisabled = loading || disabled;
    const tooltipContent = tooltip ?? title;
    const tooltipLabel =
      typeof tooltipContent === 'string' && !hasTextContent(children) ? tooltipContent : undefined;
    const statusLabel = loading ? loadingLabel : successLabel;
    const renderedStatusLabel = statusLabel ?? (size === 'icon' ? null : children);

    const button = (
      <Comp
        ref={ref}
        data-slot="button"
        data-ui-control="button"
        data-ui-size={size ?? 'default'}
        data-ui-variant={variant ?? 'default'}
        data-loading={loading ? 'true' : undefined}
        data-success={successState ? 'true' : undefined}
        aria-busy={loading || undefined}
        aria-label={tooltipLabel}
        disabled={isDisabled}
        className={cn(
          showStatus && 'relative',
          buttonVariants({ variant, size }),
          getMotionPreset('colors'),
          variant !== 'link' && getMotionPreset('press'),
          getMotionPreset('iconNudge'),
          successState && getMotionPreset('successSettle'),
          buttonPresentationClasses[presentation],
          className
        )}
        {...props}
      >
        {showStatus ? (
          <>
            <span className="invisible inline-flex items-center gap-2">{children}</span>
            <span className="pointer-events-none absolute inset-0 inline-flex items-center justify-center gap-2 px-3">
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Check className="h-4 w-4" />
              )}
              {renderedStatusLabel ? <span>{renderedStatusLabel}</span> : null}
            </span>
          </>
        ) : (
          children
        )}
      </Comp>
    );

    if (!tooltipContent) return button;

    const trigger = isDisabled ? (
      <span
        className="inline-flex"
        tabIndex={0}
        aria-disabled="true"
        aria-label={typeof tooltipContent === 'string' ? tooltipContent : undefined}
      >
        {button}
      </span>
    ) : (
      button
    );

    return (
      <Tooltip shortcut={tooltipShortcut}>
        <TooltipTrigger asChild>{trigger}</TooltipTrigger>
        <TooltipContent variant={tooltipVariant}>{tooltipContent}</TooltipContent>
      </Tooltip>
    );
  }
);

Button.displayName = 'Button';

export { Button, buttonVariants };
export type { ButtonProps };
