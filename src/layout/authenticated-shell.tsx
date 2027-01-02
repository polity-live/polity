import { CollectionPreferencesProvider } from '@/features/shared/ui/collections/CollectionPreferencesProvider';
import { memo, type ReactNode } from 'react';
import { useNavigate, useRouterState, useSearch } from '@tanstack/react-router';
import { DynamicNavigation } from '@/features/navigation/dynamic-navigation.tsx';
import { NavigationCommandDialog } from '@/features/navigation/command-dialog.tsx';
import { useScreenStore } from '@/features/shared/global-state/screen.store.tsx';
import { useNavigationStore } from '@/features/navigation/state/navigation.store.tsx';
import { I18nSyncProvider } from '@/i18n/i18n-sync-provider.tsx';
import { AlphaWarningDialog } from '@/features/shared/ui/AlphaWarningDialog.tsx';
import type { NavigationItem } from '@/features/navigation/types/navigation.types.tsx';
import { useNavigation } from '@/features/navigation/state/useNavigation.tsx';
import { SecondaryNavigationVisibleContext } from '@/features/navigation/state/navigation-layout-context';
import { usePreferenceSync } from '@/zero/preferences/usePreferenceSync.ts';
import { useAppearanceThemeSync } from '@/zero/appearance-themes/hooks';
import { useToastSettingsSync } from '@/features/notifications/hooks/useToastSettingsSync.ts';
import { MotionPage } from '@/features/shared/motion';
import {
  InternalLinkIntentPreloader,
  PrioritizedPreloadProvider,
  useGlobalZeroPreloads,
  usePrimaryRouteIdlePreloads,
  useSearchPreloads,
  useVisiblePreloadRoutes,
} from '@/zero/preloads';
import { useSwipeNavigation } from '@/features/shared/hooks/useSwipeNavigation.ts';
import { isItemActive } from '@/features/navigation/nav-items/nav-helpers.ts';
import {
  getAuthenticatedPageFrame,
  getAppShellResponsiveClasses,
  isCityDesignCanvasPath,
  isStudioProjectPath,
} from './app-shell-layout';
import { PageFrame } from './page-frame';
import { AppTutorialSessionGate } from '@/features/app-tutorial/AppTutorialSessionGate';
import { WorkspacePreviewProvider } from '@/features/shared/ui/preview/WorkspacePreview';
import { useUserState } from '@/zero/users/useUserState';

function isEntitySecondarySwipeRoute(pathname: string): boolean {
  return /^\/(?:group|user|amendment|event|blog)\/[^/]+/.test(pathname);
}

function isAgendaKeyboardNavigationRoute(pathname: string): boolean {
  return /^\/event\/[^/]+\/agenda(?:\/|$)/.test(pathname);
}

function findActiveNavigationItemIndex(
  navigationItems: NavigationItem[],
  currentRoute: string,
  isPrimary: boolean
): number {
  const activeIndex = navigationItems.findIndex(item =>
    isItemActive(item, currentRoute, isPrimary)
  );
  if (activeIndex !== -1) return activeIndex;

  let bestIndex = -1;
  let bestLength = -1;
  navigationItems.forEach((item, index) => {
    if (!item.href) return;
    const isNestedMatch = currentRoute === item.href || currentRoute.startsWith(`${item.href}/`);
    if (isNestedMatch && item.href.length > bestLength) {
      bestIndex = index;
      bestLength = item.href.length;
    }
  });
  return bestIndex;
}

export default function AuthenticatedShell({ children }: { children: ReactNode }) {
  return (
    <PrioritizedPreloadProvider>
      <AuthenticatedShellContent>{children}</AuthenticatedShellContent>
    </PrioritizedPreloadProvider>
  );
}

const EMPTY_SEARCH = {};

function SearchPreloadDemand({ pathname }: { pathname: string }) {
  const search = useSearch({
    strict: false,
    select: search => (pathname === '/search' ? search : EMPTY_SEARCH),
  });
  // Keep validated search updates local to the preload demand. Publishing the
  // matched search must not render the whole navigation frame a second time.
  useSearchPreloads(search, pathname === '/search');
  return null;
}

const GlobalSync = memo(function GlobalSync() {
  usePreferenceSync();
  useAppearanceThemeSync();
  useToastSettingsSync();
  useGlobalZeroPreloads();
  return null;
});

function AuthenticatedShellContent({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: state => state.location.pathname });
  const { currentUser, isLoading: userLoading } = useUserState();
  usePrimaryRouteIdlePreloads(Boolean(currentUser) && !userLoading);

  const navigate = useNavigate();
  const screenType = useScreenStore(state => state.screenType);
  const { navigationType, navigationView } = useNavigationStore();
  const { primaryNavItems, secondaryNavItems } = useNavigation();
  useVisiblePreloadRoutes(
    (secondaryNavItems ?? []).flatMap(item => (item.href ? [item.href] : []))
  );
  const isFullscreenOnboarding = pathname === '/' || pathname === '/onboarding';
  const pageFrame = getAuthenticatedPageFrame(pathname);
  const isSecondaryNavVisible =
    Boolean(secondaryNavItems) && ['secondary', 'combined'].includes(navigationType);
  const secondaryItems = secondaryNavItems ?? [];
  const activeSecondaryIndex = findActiveNavigationItemIndex(secondaryItems, pathname, false);
  const isSecondarySwipeEnabled =
    isSecondaryNavVisible &&
    !isStudioProjectPath(pathname) &&
    isEntitySecondarySwipeRoute(pathname) &&
    secondaryItems.length > 1 &&
    activeSecondaryIndex !== -1;

  const goToSecondaryItem = (offset: number) => {
    const target = secondaryItems[activeSecondaryIndex + offset];
    if (target?.onClick) target.onClick();
    else if (target?.href) navigate({ to: target.href } as never);
  };

  const { handlers: secondarySwipeHandlers } = useSwipeNavigation({
    enabled: isSecondarySwipeEnabled,
    excludeSelector: '[role="dialog"], [role="alertdialog"], [data-calendar-period]',
    canSwipePrev: activeSecondaryIndex > 0,
    canSwipeNext: activeSecondaryIndex >= 0 && activeSecondaryIndex < secondaryItems.length - 1,
    onSwipePrev: () => goToSecondaryItem(-1),
    onSwipeNext: () => goToSecondaryItem(1),
    keyboardMode: isAgendaKeyboardNavigationRoute(pathname) ? 'off' : 'global',
  });

  const content = isFullscreenOnboarding ? (
    <div className="bg-background min-h-screen">
      <main className="min-h-screen">
        <MotionPage>{children}</MotionPage>
      </main>
      <AlphaWarningDialog />
    </div>
  ) : (
    <div
      data-ui-shell={
        isCityDesignCanvasPath(pathname) || isStudioProjectPath(pathname) ? undefined : 'workspace'
      }
      className={`bg-background min-h-screen ${
        isCityDesignCanvasPath(pathname) || isStudioProjectPath(pathname) ? 'flow-root' : ''
      }`}
    >
      {['primary', 'combined'].includes(navigationType) && (
        <DynamicNavigation
          navigationType="primary"
          navigationView={navigationView}
          navigationItems={primaryNavItems}
          screenType={screenType}
        />
      )}
      {secondaryNavItems && ['secondary', 'combined'].includes(navigationType) && (
        <DynamicNavigation
          navigationType="secondary"
          navigationView={navigationView}
          navigationItems={secondaryNavItems}
          screenType={screenType}
        />
      )}
      <main
        className={`transition-[margin,transform,opacity] duration-[var(--motion-duration-slow)] ease-[var(--motion-ease-soft)] ${getAppShellResponsiveClasses(
          { screenType, navigationView, isSecondaryNavVisible }
        )}`}
        {...secondarySwipeHandlers}
      >
        <PageFrame frame={pageFrame}>
          <MotionPage>{children}</MotionPage>
        </PageFrame>
      </main>
      <NavigationCommandDialog
        primaryNavItems={primaryNavItems}
        secondaryNavItems={secondaryNavItems}
      />
      <AlphaWarningDialog />
    </div>
  );

  return (
    <>
      <InternalLinkIntentPreloader />
      <I18nSyncProvider>
        <CollectionPreferencesProvider>
          <WorkspacePreviewProvider>
            <SecondaryNavigationVisibleContext.Provider
              value={isSecondaryNavVisible && secondaryItems.length > 0}
            >
              <SearchPreloadDemand pathname={pathname} />
              {content}
              <AppTutorialSessionGate pathname={pathname} />
            </SecondaryNavigationVisibleContext.Provider>
          </WorkspacePreviewProvider>
        </CollectionPreferencesProvider>
      </I18nSyncProvider>
      <GlobalSync />
    </>
  );
}
