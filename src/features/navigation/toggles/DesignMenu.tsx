import { useEffect, useRef, useState } from 'react';
import { Palette } from 'lucide-react';
import { Button } from '@/features/shared/ui/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/features/shared/ui/ui/popover';
import { APP_SURFACES, POLITY_THEME } from '@/features/shared/appearance-theme';
import { useThemeStore } from '@/features/shared/global-state/theme.store';
import { useSelectAppearanceTheme } from '@/features/shared/hooks/useSelectAppearanceTheme';
import { usePreferenceState } from '@/zero/preferences/usePreferenceState';
import {
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
} from '@/features/shared/ui/ui/dropdown-menu';

const designs = [POLITY_THEME, ...APP_SURFACES];
function useDesignSelection() {
  const selectTheme = useSelectAppearanceTheme();
  const selected = useThemeStore(state => state.appearanceTheme.id);
  const { isLoading } = usePreferenceState();
  const choose = (id: string) => {
    const theme = designs.find(option => option.id === id);
    if (!isLoading && theme && theme.id !== selected) selectTheme(theme);
  };
  return { choose, selected, isLoading };
}

const designName = (theme: (typeof designs)[number]) =>
  theme.slug === 'polity' ? 'Earth' : theme.name;

export function DesignMenu() {
  const { choose, selected, isLoading } = useDesignSelection();
  return (
    <>
      <DropdownMenuRadioGroup value={selected} aria-label="Design" onValueChange={choose}>
        {designs.map(theme => (
          <DropdownMenuRadioItem
            key={theme.id}
            value={theme.id}
            disabled={isLoading}
            data-action-id="navigation.design.select"
            data-design-option={theme.slug}
            className="data-[state=checked]:bg-accent min-h-9 gap-2 pr-3 font-medium pointer-coarse:min-h-11"
          >
            {designName(theme)}
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
      <DropdownMenuSeparator />
    </>
  );
}

/** The palette shares its selection with the radio menu inside More. */
export function DesignToggle({ small = false }: { small?: boolean }) {
  const { choose, selected, isLoading } = useDesignSelection();
  const [mode, setMode] = useState<'closed' | 'hover' | 'open'>('closed');
  const hoverOnly = useRef(false);
  const popup = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const cancel = () => clearTimeout(timer.current);
  useEffect(() => cancel, []);
  const leave = () => {
    cancel();
    timer.current = setTimeout(
      () => setMode(previous => (previous === 'hover' ? 'closed' : previous)),
      160
    );
  };
  return (
    <Popover
      open={mode !== 'closed'}
      onOpenChange={open => {
        cancel();
        if (open) hoverOnly.current = false;
        setMode(open ? 'open' : 'closed');
      }}
    >
      <PopoverTrigger asChild data-action-id="navigation.design.popover.open">
        <Button
          variant="ghost"
          size="icon"
          className={small ? 'size-6' : 'size-8'}
          data-action-id="navigation.design.popover.open"
          aria-label="Design"
          onPointerEnter={event => {
            cancel();
            if (
              mode === 'closed' &&
              event.pointerType === 'mouse' &&
              window.matchMedia?.('(hover: hover)').matches
            ) {
              hoverOnly.current = true;
              setMode('hover');
            }
          }}
          onPointerLeave={leave}
          onClick={event => {
            if (mode === 'hover') {
              event.preventDefault();
              cancel();
              hoverOnly.current = false;
              setMode('open');
              if (event.detail === 0)
                popup.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
            }
          }}
        >
          <Palette aria-hidden="true" className={small ? 'size-3.5' : 'size-4'} />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        ref={popup}
        aria-label="Design"
        side="top"
        sideOffset={6}
        className="z-60 flex w-auto min-w-28 flex-col gap-1 p-1"
        onPointerEnter={cancel}
        onPointerLeave={leave}
        onFocusCapture={() => {
          hoverOnly.current = false;
          setMode('open');
        }}
        onOpenAutoFocus={event => {
          if (mode === 'hover') event.preventDefault();
        }}
        onCloseAutoFocus={event => {
          if (hoverOnly.current) event.preventDefault();
        }}
      >
        {designs.map(theme => (
          <Button
            key={theme.id}
            variant={selected === theme.id ? 'default' : 'ghost'}
            size="sm"
            aria-pressed={selected === theme.id}
            data-design-option={theme.slug}
            disabled={isLoading}
            data-action-id="navigation.design.popover.select"
            className="h-8 justify-start pointer-coarse:min-h-11"
            onClick={() => {
              choose(theme.id);
              setMode('closed');
            }}
          >
            {designName(theme)}
          </Button>
        ))}
      </PopoverContent>
    </Popover>
  );
}
