import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Dialog, DialogContent, DialogTitle } from '@/features/shared/ui/ui/dialog';
import { Sheet, SheetContent, SheetTitle } from '@/features/shared/ui/ui/sheet';
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger,
} from '@/features/shared/ui/ui/popover';
import { ToolbarButton } from '@/features/shared/ui/layout';
import { cn } from '@/features/shared/utils/utils';
import { useScreenStore } from '@/features/shared/global-state/screen.store';
import {
  parseStudioOpenPanelRequest,
  STUDIO_OPEN_PANEL_EVENT,
  STUDIO_CLOSE_PANELS_EVENT,
} from '../logic/panel-events';

type PanelPlacement = 'toolbar' | 'sidebar' | 'mobile';
const panelActionId = 'communication-studio.panel.open.toolbar';

export function useStudioMobile() {
  const screenType = useScreenStore(state => state.screenType);
  const [mobile, setMobile] = useState(false);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const q = matchMedia('(max-width: 767px)'),
      sync = () => setMobile(q.matches);
    sync();
    q.addEventListener('change', sync);
    return () => q.removeEventListener('change', sync);
  }, []);
  return screenType === 'automatic' ? mobile : screenType === 'mobile';
}

function findVisibleNavigationAnchor(navigationItemId?: string) {
  if (!navigationItemId) return null;
  return (
    [...document.querySelectorAll<HTMLElement>('[data-navigation-item-id]')].find(element => {
      if (element.dataset.navigationItemId !== navigationItemId) return false;
      const rect = element.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    }) ?? null
  );
}

function isRightSidebarAnchor(anchor: HTMLElement) {
  const navigation = anchor.closest<HTMLElement>('[data-navigation-type="secondary"]');
  if (!navigation) return false;
  const rect = navigation.getBoundingClientRect();
  return rect.width > 0 && rect.height > rect.width && rect.left >= window.innerWidth / 2;
}

export function StudioPanel({
  label,
  icon,
  pressed,
  children,
  large = false,
  compact = false,
  panelKey,
  side = 'bottom',
  navigationItemId,
  toolbarTrigger = true,
  keepOpenOnCanvasInteraction = false,
  keepOpenOnDialogInteraction = false,
  unmountWhenClosed = false,
}: {
  label: string;
  icon?: ReactNode;
  pressed?: boolean;
  children: ReactNode;
  large?: boolean;
  compact?: boolean;
  panelKey?: string;
  side?: 'top' | 'bottom';
  navigationItemId?: string;
  toolbarTrigger?: boolean;
  keepOpenOnCanvasInteraction?: boolean;
  keepOpenOnDialogInteraction?: boolean;
  unmountWhenClosed?: boolean;
}) {
  const mobile = useStudioMobile();
  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState<PanelPlacement>('toolbar');
  const [container] = useState(() =>
    typeof document === 'undefined' ? null : document.createElement('div')
  );
  const trigger = useRef<HTMLElement | null>(null);
  const toolbarButton = useRef<HTMLButtonElement>(null);
  const navigationAnchor = useRef<HTMLElement | null>(null);
  const restoreNavigationFocus = useRef(true);

  const change = (
    next: boolean,
    nextPlacement = placement,
    nextTrigger = document.activeElement as HTMLElement | null
  ) => {
    if (next) {
      trigger.current = nextTrigger;
      setPlacement(nextPlacement);
    }
    setOpen(next);
    window.dispatchEvent(new CustomEvent('studio-panel', { detail: next }));
  };

  useEffect(
    () => () => {
      if (open) window.dispatchEvent(new CustomEvent('studio-panel', { detail: false }));
    },
    [open]
  );

  useEffect(() => {
    const listener = (event: Event) => {
      const request = parseStudioOpenPanelRequest((event as CustomEvent).detail);
      if (!request) return;

      if (request.panelKey !== panelKey) {
        if (request.origin === 'secondary-navigation' && open && placement === 'sidebar') {
          restoreNavigationFocus.current = false;
          change(false);
        }
        return;
      }

      if (request.origin === 'secondary-navigation') {
        const anchor = findVisibleNavigationAnchor(request.navigationItemId);
        navigationAnchor.current = anchor;
        restoreNavigationFocus.current = true;
        if (anchor && isRightSidebarAnchor(anchor)) {
          change(true, 'sidebar', anchor);
          return;
        }
        if (anchor) {
          change(true, 'mobile', anchor);
          return;
        }
      }

      navigationAnchor.current = null;
      change(true, 'toolbar', side === 'top' ? (toolbarButton.current ?? undefined) : undefined);
    };
    window.addEventListener(STUDIO_OPEN_PANEL_EVENT, listener);
    return () => window.removeEventListener(STUDIO_OPEN_PANEL_EVENT, listener);
  }, [open, panelKey, placement, side]);

  const mount = useCallback(
    (node: HTMLDivElement | null) => {
      if (node && container && container.parentNode !== node) node.appendChild(container);
    },
    [container]
  );

  useEffect(() => {
    const close = () => change(false);
    window.addEventListener(STUDIO_CLOSE_PANELS_EVENT, close);
    return () => window.removeEventListener(STUDIO_CLOSE_PANELS_EVENT, close);
  }, [placement]);
  const restoreToolbarFocus = (event: Event) => {
    event.preventDefault();
    const focused = document.activeElement;
    // Keep focus in the menu or panel opened while this panel was closing.
    if (focused?.closest('[data-slot="dropdown-menu-content"]')) return;
    if (focused?.closest('[data-canvas-focus-occluder]') && !container?.contains(focused)) return;
    if (focused !== trigger.current && focused?.closest('[role="toolbar"]')) return;
    trigger.current?.focus();
  };
  const restoreSidebarFocus = (event: Event) => {
    event.preventDefault();
    if (restoreNavigationFocus.current) navigationAnchor.current?.focus();
    restoreNavigationFocus.current = true;
  };
  const content = <div ref={mount} />;
  const preserveLayerRenameOnEscape = (event: KeyboardEvent) => {
    if (event.target instanceof Element && event.target.closest('[data-studio-layer-name-input]'))
      event.preventDefault();
  };
  const preserveShowDialog = (event: Event) => {
    if (
      keepOpenOnDialogInteraction &&
      event.target instanceof Element &&
      event.target.closest('[data-studio-show-dialog], [data-studio-show-select]')
    )
      event.preventDefault();
    if (
      keepOpenOnCanvasInteraction &&
      event.target instanceof Element &&
      event.target.closest('[data-canvas-engine="konva"]')
    )
      event.preventDefault();
  };
  const toolbarPopover = !mobile && !large;
  const toolbarOpen = open && placement === 'toolbar' && toolbarTrigger;
  const mobileOpen = open && placement === 'mobile';
  const sidebarOpen = open && placement === 'sidebar';
  const triggerButton = (
    <ToolbarButton
      ref={toolbarButton}
      tooltip={mobile ? undefined : label}
      aria-label={label}
      aria-haspopup={toolbarPopover ? undefined : 'dialog'}
      data-action-id="communication-studio.panel.open.toolbar"
      data-navigation-item-id={navigationItemId}
      isDropdown
      pressed={pressed || open}
      onClick={toolbarPopover ? undefined : event => change(true, 'toolbar', event.currentTarget)}
    >
      {icon ?? label}
    </ToolbarButton>
  );

  return (
    <>
      {container && (!unmountWhenClosed || open) && createPortal(children, container)}
      {toolbarTrigger &&
        (toolbarPopover ? (
          <Popover
            open={toolbarOpen}
            onOpenChange={next => {
              if (next) change(true, 'toolbar');
              else change(false);
            }}
          >
            <PopoverTrigger asChild data-action-id={panelActionId}>
              {triggerButton}
            </PopoverTrigger>
            <PopoverContent
              data-canvas-focus-occluder
              aria-label={label}
              onEscapeKeyDown={preserveLayerRenameOnEscape}
              className={cn(
                'z-[60] max-h-[75dvh] overflow-auto',
                side === 'top' && compact ? 'w-80 max-w-[90vw]' : 'w-[min(28rem,90vw)]'
              )}
              side={side}
              align="start"
              onCloseAutoFocus={restoreToolbarFocus}
              onInteractOutside={preserveShowDialog}
            >
              {content}
            </PopoverContent>
          </Popover>
        ) : (
          triggerButton
        ))}

      <Popover
        open={sidebarOpen}
        onOpenChange={() => {
          restoreNavigationFocus.current = true;
          change(false);
        }}
      >
        <PopoverAnchor virtualRef={navigationAnchor} />
        <PopoverContent
          data-canvas-focus-occluder
          onEscapeKeyDown={preserveLayerRenameOnEscape}
          aria-label={label}
          side="left"
          align="start"
          sideOffset={8}
          collisionPadding={8}
          updatePositionStrategy="always"
          onCloseAutoFocus={restoreSidebarFocus}
          onInteractOutside={event => {
            preserveShowDialog(event);
            if (
              keepOpenOnCanvasInteraction &&
              event.target instanceof Element &&
              event.target.closest('[data-canvas-engine="konva"]')
            )
              event.preventDefault();
          }}
          className={cn(
            'max-h-[calc(100dvh-1rem)] overflow-auto p-2',
            compact
              ? 'w-80 max-w-[calc(100vw-5rem)]'
              : large
                ? 'w-[min(56rem,calc(100vw-5rem))]'
                : 'w-[min(28rem,calc(100vw-5rem))]'
          )}
        >
          {content}
        </PopoverContent>
      </Popover>

      {mobile || mobileOpen ? (
        <Sheet open={(toolbarOpen && mobile) || mobileOpen} onOpenChange={() => change(false)}>
          <SheetContent
            data-canvas-focus-occluder
            onEscapeKeyDown={preserveLayerRenameOnEscape}
            onCloseAutoFocus={restoreToolbarFocus}
            side="bottom"
            className="z-[60] max-h-[85dvh] overflow-auto"
          >
            <SheetTitle>{label}</SheetTitle>
            {content}
          </SheetContent>
        </Sheet>
      ) : large ? (
        <Dialog open={toolbarOpen} onOpenChange={() => change(false)}>
          <DialogContent
            data-canvas-focus-occluder
            onEscapeKeyDown={preserveLayerRenameOnEscape}
            onCloseAutoFocus={restoreToolbarFocus}
            className="z-[60] max-h-[85dvh] max-w-4xl overflow-auto"
          >
            <DialogTitle>{label}</DialogTitle>
            {content}
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}
