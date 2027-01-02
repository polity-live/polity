import { featureThemeClassName, getMotionPreset } from '@/features/shared/theme';
import { BadgeControl } from '@/features/shared/ui/status';
import { Button, buttonVariants } from '@/features/shared/ui/ui/button.tsx';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/features/shared/ui/ui/tooltip.tsx';
import { cn } from '@/features/shared/utils/utils.ts';
import { iconMap } from '@/features/navigation/nav-items/icon-map.tsx';
import {
  commandDialogShortcut,
  getShortcutForItem,
} from '@/features/navigation/nav-keyboard/keyboard-navigation.ts';
import type { KeyboardShortcutDefinition } from '@/features/shared/keyboard/keyboard-shortcut';
import { useTranslation } from '@/features/shared/hooks/use-translation.ts';
import React from 'react';
import { revealSelectedItem } from '@/features/shared/ui/navigation/revealSelectedItem';
import { Link } from '@tanstack/react-router';
import { isItemActive } from './nav-helpers.ts';
import { Loader2 } from 'lucide-react';
import type { NavigationItem, ScreenType } from '@/features/navigation/types/navigation.types';

export interface NavItemListViewProps {
  navigationItems: any;
  isMobile: any;
  isPrimary: any;
  navigationView: any;
  screenType: ScreenType;
  pathname: any;
  hash: any;
  isRouterPending: any;
  normalizedHash: any;
  currentRoute: any;
  loadingItem: any;
  setLoadingItem: any;
  handleItemClick: any;
}

function NavigationItemTooltip({
  children,
  enabled,
  label,
  shortcut,
  side,
}: {
  children: React.ReactElement;
  enabled: boolean;
  label: string;
  shortcut?: KeyboardShortcutDefinition;
  side: React.ComponentProps<typeof TooltipContent>['side'];
}) {
  if (!enabled) return children;

  return (
    <Tooltip shortcut={shortcut}>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side={side}>{label}</TooltipContent>
    </Tooltip>
  );
}

function getNavigationBadgeLabel(badge: NavigationItem['badge']) {
  if (!(typeof badge === 'number' && badge > 0)) return undefined;
  return badge > 99 ? '99+' : String(badge);
}

function getNavigationLinkLabel(item: NavigationItem) {
  const badgeLabel = getNavigationBadgeLabel(item.badge);
  return badgeLabel ? `${item.label}, ${badgeLabel}` : item.label;
}

function NavigationItemIcon({ item, className }: { item: NavigationItem; className: string }) {
  const Icon = iconMap[item.icon as keyof typeof iconMap];
  const badgeLabel = getNavigationBadgeLabel(item.badge);

  return (
    <span data-slot="navigation-item-icon" className="relative inline-flex shrink-0">
      {React.createElement(Icon, { className })}
      {badgeLabel !== undefined && (
        <BadgeControl
          aria-hidden="true"
          data-slot="navigation-item-badge"
          className="ring-background bg-foreground text-background pointer-events-none absolute top-0 right-0 flex h-4 min-w-4 translate-x-[65%] -translate-y-[55%] items-center justify-center px-0.5 py-0 leading-none tabular-nums ring-2"
          shape="pill"
          size="tiny"
          variant="default"
        >
          {badgeLabel}
        </BadgeControl>
      )}
    </span>
  );
}

function tutorialAnchor(item: any, isPrimary: boolean): string {
  if (isPrimary) return `primary-${item.id}`;
  const aliases: Record<string, string> = {
    memberships: 'memberships',
    amendments: 'amendments',
    events: 'events',
    'blogs-and-statements': 'publications',
    operation: 'operation',
    network: 'network',
    text: 'amendment-text',
    changeRequests: 'change-requests',
    process: 'process',
  };
  return `secondary-${aliases[item.id] ?? item.id}`;
}

const NavigationIconItem = React.memo(function NavigationIconItem({
  item,
  active,
  isPrimary,
  tooltipEnabled,
  tooltipLabel,
  shortcut,
}: {
  item: any;
  active: boolean;
  isPrimary: boolean;
  tooltipEnabled: boolean;
  tooltipLabel: string;
  shortcut?: KeyboardShortcutDefinition;
}) {
  return (
    <NavigationItemTooltip
      enabled={tooltipEnabled}
      label={tooltipLabel}
      shortcut={shortcut}
      side="right"
    >
      <Link
        to={item.href || '#'}
        preload="intent"
        aria-label={getNavigationLinkLabel(item)}
        data-navigation-item-id={item.id}
        data-nav-selected={active || undefined}
        ref={active ? revealSelectedItem : undefined}
        data-slot="button"
        data-tutorial-anchor={tutorialAnchor(item, isPrimary)}
        className={cn(
          buttonVariants({ variant: 'ghost', size: 'icon' }),
          getMotionPreset('colors'),
          getMotionPreset('press'),
          getMotionPreset('iconNudge'),
          'relative h-12 w-12 flex-shrink-0 max-[360px]:w-11',
          active && 'bg-accent text-accent-foreground'
        )}
        onClick={e => {
          if (item.onClick) {
            e.preventDefault();
            item.onClick();
          }
        }}
        data-action-id="navigation.item.icon.open"
      >
        <NavigationItemIcon item={item} className={cn('h-5 w-5', active && 'text-primary')} />
      </Link>
    </NavigationItemTooltip>
  );
});

export function NavItemListView({
  navigationItems,
  isMobile,
  isPrimary,
  navigationView,
  screenType,
  currentRoute,
  loadingItem,
  handleItemClick,
}: NavItemListViewProps) {
  const { t } = useTranslation();
  const commandBoxHint = t('navigation.commandDialog.shortcut.hint');
  const isCommandBoxSearchItem = (item: any) => isPrimary && item.id === 'search';
  const getItemShortcut = (item: any) =>
    isCommandBoxSearchItem(item) ? commandDialogShortcut : getShortcutForItem(item.id);
  const getItemTooltipLabel = (item: any) =>
    isCommandBoxSearchItem(item) ? commandBoxHint : item.label;
  const shouldShowNavigationTooltip = (item: any, iconOnly = false) =>
    !isMobile && (iconOnly || isCommandBoxSearchItem(item) || Boolean(getItemShortcut(item)));

  if (navigationView === 'asButton') {
    return (
      <div className="scrollbar-hide max-h-[70vh] w-full max-w-[42rem] overflow-y-auto">
        <div
          className={cn(
            featureThemeClassName('navigationNavItemListLayout'),
            'gap-2 p-1 sm:gap-4 sm:p-2'
          )}
        >
          {/* Use different layout for fewer items */}
          {navigationItems.length <= 4 ? (
            <div className="col-span-full flex flex-wrap justify-center gap-2 sm:gap-4">
              {navigationItems.map((item: any) => (
                <NavigationItemTooltip
                  key={item.id}
                  enabled={shouldShowNavigationTooltip(item)}
                  label={getItemTooltipLabel(item)}
                  shortcut={getItemShortcut(item)}
                  side="top"
                >
                  <Button
                    asChild
                    variant="ghost"
                    className={cn(
                      'hover:bg-accent relative h-24 w-[calc(50%-0.5rem)] max-w-36 min-w-0 flex-col gap-2 px-1 whitespace-normal',
                      isItemActive(item, currentRoute, isPrimary) &&
                        'bg-accent text-accent-foreground'
                    )}
                    data-action-id="navigation.item.overlay.compact.open"
                  >
                    <Link
                      to={item.href || '#'}
                      preload="intent"
                      aria-label={getNavigationLinkLabel(item)}
                      aria-disabled={loadingItem === item.id}
                      data-navigation-item-id={item.id}
                      data-nav-selected={isItemActive(item, currentRoute, isPrimary) || undefined}
                      data-tutorial-anchor={tutorialAnchor(item, isPrimary)}
                      data-action-id="navigation.item.overlay.compact.open"
                      onClick={e => {
                        if (loadingItem === item.id) {
                          e.preventDefault();
                          return;
                        }
                        if (item.onClick) {
                          e.preventDefault();
                          handleItemClick(item);
                        }
                      }}
                    >
                      <span className="order-last max-w-full text-center text-[0.8125rem] leading-tight [overflow-wrap:anywhere] hyphens-auto whitespace-normal">
                        {item.label}
                      </span>
                      {loadingItem === item.id ? (
                        <Loader2 className="h-8 w-8 animate-spin" />
                      ) : (
                        <NavigationItemIcon
                          item={item}
                          className={cn(
                            'h-8 w-8',
                            isItemActive(item, currentRoute, isPrimary) && 'text-primary'
                          )}
                        />
                      )}
                    </Link>
                  </Button>
                </NavigationItemTooltip>
              ))}
            </div>
          ) : (
            // Original layout for 5+ items
            navigationItems.map((item: any) => (
              <NavigationItemTooltip
                key={item.id}
                enabled={shouldShowNavigationTooltip(item)}
                label={getItemTooltipLabel(item)}
                shortcut={getItemShortcut(item)}
                side="top"
              >
                <Button
                  asChild
                  variant="ghost"
                  className={cn(
                    'hover:bg-accent relative h-24 w-full min-w-0 flex-col gap-2 px-1 whitespace-normal',
                    isItemActive(item, currentRoute, isPrimary) &&
                      'bg-accent text-accent-foreground'
                  )}
                  data-action-id="navigation.item.overlay.grid.open"
                >
                  <Link
                    to={item.href || '#'}
                    preload="intent"
                    aria-label={getNavigationLinkLabel(item)}
                    aria-disabled={loadingItem === item.id}
                    data-navigation-item-id={item.id}
                    data-nav-selected={isItemActive(item, currentRoute, isPrimary) || undefined}
                    data-tutorial-anchor={tutorialAnchor(item, isPrimary)}
                    data-action-id="navigation.item.overlay.grid.open"
                    onClick={e => {
                      if (loadingItem === item.id) {
                        e.preventDefault();
                        return;
                      }
                      if (item.onClick) {
                        e.preventDefault();
                        handleItemClick(item);
                      }
                    }}
                  >
                    <span className="order-last max-w-full text-center text-[0.8125rem] leading-tight [overflow-wrap:anywhere] hyphens-auto whitespace-normal">
                      {item.label}
                    </span>
                    {loadingItem === item.id ? (
                      <Loader2 className="h-8 w-8 animate-spin" />
                    ) : (
                      <NavigationItemIcon
                        item={item}
                        className={cn(
                          'h-8 w-8',
                          isItemActive(item, currentRoute, isPrimary) && 'text-primary'
                        )}
                      />
                    )}
                  </Link>
                </Button>
              </NavigationItemTooltip>
            ))
          )}
        </div>
      </div>
    );
  }

  if (navigationView === 'asButtonList') {
    const scrollerClasses =
      screenType === 'mobile'
        ? 'scrollbar-hide overflow-x-auto'
        : screenType === 'desktop'
          ? 'overflow-visible'
          : 'scrollbar-hide overflow-x-auto md:overflow-visible';
    const listClasses =
      screenType === 'mobile'
        ? 'flex min-w-max items-center justify-center gap-1 px-2 max-[360px]:gap-0 max-[360px]:px-1'
        : screenType === 'desktop'
          ? 'flex flex-col items-center gap-2'
          : 'flex min-w-max items-center justify-center gap-1 px-2 max-[360px]:gap-0 max-[360px]:px-1 md:min-w-0 md:flex-col md:gap-2 md:px-0';

    return (
      <div
        className={cn(scrollerClasses, 'overscroll-x-contain')}
        data-horizontal-rail=""
        data-tutorial-horizontal-scroller={
          isPrimary && screenType !== 'desktop' ? 'primary-navigation' : undefined
        }
      >
        <div className={listClasses}>
          {navigationItems.map((item: any) => (
            <NavigationIconItem
              key={item.id}
              item={item}
              active={isItemActive(item, currentRoute, isPrimary)}
              isPrimary={isPrimary}
              tooltipEnabled={shouldShowNavigationTooltip(item, true)}
              tooltipLabel={getItemTooltipLabel(item)}
              shortcut={getItemShortcut(item)}
            />
          ))}
        </div>
      </div>
    );
  }

  if (navigationView === 'asLabeledButtonList') {
    const scrollerClasses =
      screenType === 'mobile'
        ? 'scrollbar-hide overflow-x-auto'
        : screenType === 'desktop'
          ? 'overflow-visible'
          : 'scrollbar-hide overflow-x-auto md:overflow-visible';
    const listClasses =
      screenType === 'mobile'
        ? 'flex min-w-max items-center justify-center gap-1 px-2 max-[360px]:gap-0 max-[360px]:px-1'
        : screenType === 'desktop'
          ? 'flex flex-col gap-2'
          : 'flex min-w-max items-center justify-center gap-1 px-2 max-[360px]:gap-0 max-[360px]:px-1 md:min-w-0 md:flex-col md:gap-2 md:px-0';
    const buttonClasses =
      screenType === 'mobile'
        ? 'hover:bg-accent flex h-16 min-w-16 flex-shrink-0 flex-col gap-1 px-2'
        : screenType === 'desktop'
          ? 'h-12 w-full flex-shrink-0 justify-start gap-3 px-3'
          : 'hover:bg-accent flex h-16 min-w-16 flex-shrink-0 flex-col gap-1 px-2 md:h-12 md:w-full md:flex-row md:justify-start md:gap-3 md:px-3';
    const labelClasses =
      screenType === 'mobile'
        ? 'text-center text-xs leading-tight whitespace-nowrap'
        : screenType === 'desktop'
          ? 'truncate text-sm'
          : 'text-center text-xs leading-tight whitespace-nowrap md:truncate md:text-left md:text-sm';

    return (
      <div
        className={cn(scrollerClasses, 'overscroll-x-contain')}
        data-horizontal-rail=""
        data-tutorial-horizontal-scroller={
          isPrimary && screenType !== 'desktop' ? 'primary-navigation' : undefined
        }
      >
        <div className={listClasses}>
          {navigationItems.map((item: any) => (
            <NavigationItemTooltip
              key={item.id}
              enabled={shouldShowNavigationTooltip(item)}
              label={getItemTooltipLabel(item)}
              shortcut={getItemShortcut(item)}
              side="right"
            >
              <Button
                asChild
                variant="ghost"
                className={cn(
                  buttonClasses,
                  isItemActive(item, currentRoute, isPrimary) && 'bg-accent text-accent-foreground'
                )}
                data-action-id="navigation.item.labeled.open"
              >
                <Link
                  to={item.href || '#'}
                  preload="intent"
                  ref={isItemActive(item, currentRoute, isPrimary) ? revealSelectedItem : undefined}
                  aria-label={getNavigationLinkLabel(item)}
                  data-navigation-item-id={item.id}
                  data-nav-selected={isItemActive(item, currentRoute, isPrimary) || undefined}
                  data-tutorial-anchor={tutorialAnchor(item, isPrimary)}
                  data-action-id="navigation.item.labeled.open"
                  onClick={e => {
                    if (item.onClick) {
                      e.preventDefault();
                      item.onClick();
                    }
                  }}
                >
                  <NavigationItemIcon
                    item={item}
                    className={cn(
                      'h-5 w-5 flex-shrink-0',
                      isItemActive(item, currentRoute, isPrimary) && 'text-primary'
                    )}
                  />
                  <span className={labelClasses}>{item.label}</span>
                </Link>
              </Button>
            </NavigationItemTooltip>
          ))}
        </div>
      </div>
    );
  }

  return null;
}
