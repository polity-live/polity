import { featureThemeClassName } from '@/features/shared/theme';
import { useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { Link } from '@tanstack/react-router';
import {
  BookOpen,
  Bot,
  Calendar,
  ChevronDown,
  FileText,
  GraduationCap,
  LogOut,
  MessageSquareText,
  Search,
  Settings,
  User,
  X,
} from 'lucide-react';

import { FormControlInput } from '@/features/shared/ui/form';
import { ScrollableAlertDialogContent, ScrollableDialogContent } from '@/features/shared/ui/dialog';
import { Avatar, AvatarFallback, AvatarImage } from '@/features/shared/ui/ui/avatar.tsx';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/features/shared/ui/ui/alert-dialog.tsx';
import { Button } from '@/features/shared/ui/ui/button.tsx';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/features/shared/ui/ui/collapsible.tsx';
import { Popover, PopoverContent, PopoverTrigger } from '@/features/shared/ui/ui/popover.tsx';
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/features/shared/ui/ui/dialog.tsx';
import { cn } from '@/features/shared/utils/utils.ts';
import type { UserMenuAmendment, UserMenuEvent, UserMenuGroup } from './logic/userMenuItems';

export type { UserMenuAmendment, UserMenuEvent, UserMenuGroup } from './logic/userMenuItems';

const optionClassName =
  'flex w-full min-w-0 items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm outline-hidden hover:bg-accent hover:text-accent-foreground focus:bg-accent focus:text-accent-foreground [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:pointer-events-none';
const sectionTriggerClassName = cn(
  optionClassName,
  'group text-muted-foreground justify-between text-xs font-semibold'
);
const sectionChevronClassName = 'size-4 transition-transform group-data-[state=open]:rotate-180';
const searchStatusClassName = 'text-muted-foreground px-2 py-1 text-xs';
const separatorClassName = 'bg-border -mx-1 my-1 h-px shrink-0 border-0';
const optionSelector = '[data-user-menu-option]';

function moveFocusWithArrow(
  event: KeyboardEvent,
  key: 'ArrowDown' | 'ArrowUp',
  target: HTMLElement | null | undefined
) {
  if (
    event.key !== key ||
    !target ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey
  ) {
    return;
  }
  event.preventDefault();
  target.focus();
}

function handleSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;

  const section = event.currentTarget.closest('[data-user-menu-search-section]');
  const selector = event.key === 'ArrowDown' ? `a${optionSelector}` : '[aria-expanded]';
  moveFocusWithArrow(event, event.key, section?.querySelector<HTMLElement>(selector));
}

function handlePanelKeyDown(event: KeyboardEvent<HTMLDivElement>) {
  if (
    event.defaultPrevented ||
    (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') ||
    !(event.target instanceof HTMLElement)
  ) {
    return;
  }
  const current = event.target.closest<HTMLElement>(optionSelector);
  if (!current) return;

  const options = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(optionSelector));
  const next = options[options.indexOf(current) + (event.key === 'ArrowDown' ? 1 : -1)];
  moveFocusWithArrow(event, event.key, next);
}

interface UserMenuViewLabels {
  profile: string;
  settings: string;
  docs: string;
  docsDialogDescription: string;
  tutorial: string;
  aiAssistant: string;
  documentation: string;
  feedback: string;
  groups: string;
  events: string;
  amendments: string;
  eventFallback: string;
  amendmentFallback: string;
  searchGroupsPlaceholder: string;
  searchEventsPlaceholder: string;
  searchAmendmentsPlaceholder: string;
  searchNoResults: string;
  clear: string;
  loading: string;
  logout: string;
  logoutConfirm: string;
  cancel: string;
}

interface UserMenuViewProps {
  className?: string;
  isMobile?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  displayName: string;
  displayEmail: string;
  displayAvatar?: string;
  userInitials: string;
  profileHref: string;
  settingsHref: string;
  docsHref?: string;
  navigationEntitiesLoading: boolean;
  groups: UserMenuGroup[];
  events: UserMenuEvent[];
  amendments: UserMenuAmendment[];
  showGroupSearch: boolean;
  showEventSearch: boolean;
  showAmendmentSearch: boolean;
  groupSearchQuery: string;
  eventSearchQuery: string;
  amendmentSearchQuery: string;
  groupSearchInputRef: RefObject<HTMLInputElement | null>;
  eventSearchInputRef: RefObject<HTMLInputElement | null>;
  amendmentSearchInputRef: RefObject<HTMLInputElement | null>;
  labels: UserMenuViewLabels;
  logoutDialogOpen: boolean;
  onLogoutDialogOpenChange: (open: boolean) => void;
  onGroupSearchChange: (query: string) => void;
  onEventSearchChange: (query: string) => void;
  onAmendmentSearchChange: (query: string) => void;
  onClearGroupSearch: () => void;
  onClearEventSearch: () => void;
  onClearAmendmentSearch: () => void;
  onLogout: () => void | Promise<void>;
}

export function UserMenuView({
  className,
  isMobile,
  open,
  onOpenChange,
  displayName,
  displayEmail,
  displayAvatar,
  userInitials,
  profileHref,
  settingsHref,
  docsHref = '/docs',
  navigationEntitiesLoading,
  groups,
  events,
  amendments,
  showGroupSearch,
  showEventSearch,
  showAmendmentSearch,
  groupSearchQuery,
  eventSearchQuery,
  amendmentSearchQuery,
  groupSearchInputRef,
  eventSearchInputRef,
  amendmentSearchInputRef,
  labels,
  logoutDialogOpen,
  onLogoutDialogOpenChange,
  onGroupSearchChange,
  onEventSearchChange,
  onAmendmentSearchChange,
  onClearGroupSearch,
  onClearEventSearch,
  onClearAmendmentSearch,
  onLogout,
}: UserMenuViewProps) {
  const [documentationDialogOpen, setDocumentationDialogOpen] = useState(false);
  const openedWithKeyboard = useRef(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const profileLinkRef = useRef<HTMLAnchorElement>(null);
  const hasGroups = groups.length > 0 || showGroupSearch;
  const hasEvents = events.length > 0 || showEventSearch;
  const hasAmendments = amendments.length > 0 || showAmendmentSearch;
  const closeMenu = () => onOpenChange?.(false);
  const restoreTriggerFocus = (event: Event) => {
    if (!triggerRef.current) return;
    event.preventDefault();
    triggerRef.current.focus({ preventScroll: true });
  };

  return (
    <>
      <Popover open={open} onOpenChange={onOpenChange} modal={false}>
        <PopoverTrigger asChild data-action-scope="presentation">
          <Button
            ref={triggerRef}
            data-user-menu-trigger
            data-action-id="navigation.user-menu.open"
            variant="ghost"
            onPointerDown={() => {
              openedWithKeyboard.current = false;
            }}
            onKeyDown={event => {
              if (event.key === 'Enter' || event.key === ' ') openedWithKeyboard.current = true;
              if (event.key === 'ArrowDown' && !open && onOpenChange) {
                event.preventDefault();
                openedWithKeyboard.current = true;
                onOpenChange(true);
              }
            }}
            className={cn(
              'hover:bg-accent h-10 w-10 rounded-md p-0',
              isMobile && 'h-12 w-12',
              className
            )}
          >
            <Avatar className={cn('h-8 w-8', isMobile && 'h-10 w-10')}>
              <AvatarImage src={displayAvatar} alt={displayName} />
              <AvatarFallback className="text-xs font-medium">{userInitials}</AvatarFallback>
            </Avatar>
            <span className="sr-only">{labels.profile}</span>
          </Button>
        </PopoverTrigger>

        <PopoverContent
          ref={panelRef}
          align="end"
          collisionPadding={0}
          aria-label={labels.profile}
          data-user-menu-content
          className="flex max-h-[min(80dvh,var(--radix-popover-content-available-height))] w-64 flex-col overflow-hidden p-1 shadow-md"
          onKeyDown={handlePanelKeyDown}
          onOpenAutoFocus={event => {
            event.preventDefault();
            const target = openedWithKeyboard.current ? profileLinkRef.current : panelRef.current;
            openedWithKeyboard.current = false;
            target?.focus({ preventScroll: true });
          }}
          onCloseAutoFocus={event => {
            if (documentationDialogOpen || logoutDialogOpen) event.preventDefault();
          }}
        >
          <div className="shrink-0 px-2 py-1.5 text-sm font-normal">
            <div className="flex flex-col space-y-1">
              <p className="text-sm leading-none font-medium">{displayName}</p>
              <p className="text-muted-foreground text-xs leading-none">{displayEmail}</p>
            </div>
          </div>

          <hr className={separatorClassName} />

          <Link
            ref={profileLinkRef}
            data-user-menu-option
            data-action-id="navigation.user-menu.profile.open"
            to={profileHref}
            preload="intent"
            className={cn(optionClassName, 'shrink-0')}
            data-tutorial-anchor="avatar-profile"
            onClick={closeMenu}
          >
            <User className="text-muted-foreground mr-2" />
            {labels.profile}
          </Link>

          <Link
            data-user-menu-option
            data-action-id="navigation.user-menu.settings.open"
            to={settingsHref}
            preload="intent"
            className={cn(optionClassName, 'shrink-0')}
            data-tutorial-anchor="avatar-settings"
            onClick={closeMenu}
          >
            <Settings className="text-muted-foreground mr-2" />
            {labels.settings}
          </Link>

          <button
            type="button"
            data-user-menu-option
            className={cn(optionClassName, 'shrink-0')}
            onClick={() => {
              closeMenu();
              setDocumentationDialogOpen(true);
            }}
            data-action-id="navigation.user-menu.docs-dialog.open"
          >
            <BookOpen className="text-muted-foreground mr-2" />
            {labels.docs}
          </button>

          {navigationEntitiesLoading ? (
            <>
              <hr className={separatorClassName} />
              <p
                role="status"
                data-testid="user-menu-navigation-loading"
                className="text-muted-foreground px-2 py-1.5 text-xs"
              >
                {labels.loading}
              </p>
            </>
          ) : null}
          {hasGroups || hasEvents || hasAmendments ? (
            <div
              data-testid="user-menu-navigation-sections"
              className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain"
            >
              {hasGroups ? (
                <Collapsible
                  defaultOpen
                  data-testid="user-menu-groups-section"
                  data-user-menu-search-section
                  className="w-full min-w-0 overflow-x-hidden"
                >
                  <hr className={separatorClassName} />
                  <CollapsibleTrigger
                    className={sectionTriggerClassName}
                    data-user-menu-option
                    data-action-id="navigation.user-menu.groups.toggle"
                    data-action-kind="interaction"
                    onKeyDown={event =>
                      moveFocusWithArrow(event, 'ArrowDown', groupSearchInputRef.current)
                    }
                  >
                    {labels.groups}
                    <ChevronDown aria-hidden="true" className={sectionChevronClassName} />
                  </CollapsibleTrigger>
                  <CollapsibleContent className="overflow-hidden pb-5">
                    {showGroupSearch ? (
                      <div className="shrink-0 px-2 pb-1">
                        <div className="relative">
                          <Search className="text-muted-foreground absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2" />
                          <FormControlInput
                            ref={groupSearchInputRef}
                            value={groupSearchQuery}
                            onChange={event => onGroupSearchChange(event.target.value)}
                            onKeyDown={handleSearchKeyDown}
                            aria-label={labels.searchGroupsPlaceholder}
                            placeholder={labels.searchGroupsPlaceholder}
                            className="h-8 w-full pr-8 pl-8 text-xs"
                          />
                          {groupSearchQuery.length > 0 ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={onClearGroupSearch}
                              className="text-muted-foreground hover:text-foreground absolute top-1/2 right-1 h-6 w-6 -translate-y-1/2"
                              aria-label={labels.clear}
                              data-action-id="navigation.user-menu.groups-search.clear"
                            >
                              <X className="h-3 w-3" />
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    ) : null}
                    <div
                      data-testid="user-menu-groups-list"
                      className="max-h-48 min-h-0 overflow-x-hidden overflow-y-auto overscroll-contain"
                    >
                      {groups.map((group, index) => (
                        <Link
                          key={group.id}
                          data-user-menu-option
                          to="/group/$id"
                          params={{ id: group.id }}
                          preload="intent"
                          className={optionClassName}
                          onClick={closeMenu}
                          onKeyDown={
                            index === 0
                              ? keyEvent =>
                                  moveFocusWithArrow(
                                    keyEvent,
                                    'ArrowUp',
                                    groupSearchInputRef.current
                                  )
                              : undefined
                          }
                        >
                          <Avatar className="h-5 w-5 shrink-0">
                            <AvatarImage
                              src={group.image_url ?? undefined}
                              alt={group.name ?? undefined}
                            />
                            <AvatarFallback
                              className={featureThemeClassName(
                                'agendaAccreditationSectionThemedText'
                              )}
                            >
                              {group.name?.[0]?.toUpperCase() || 'G'}
                            </AvatarFallback>
                          </Avatar>
                          <span className="min-w-0 truncate text-sm">{group.name}</span>
                        </Link>
                      ))}
                    </div>
                    {showGroupSearch && groups.length === 0 ? (
                      <p role="status" className={searchStatusClassName}>
                        {labels.searchNoResults}
                      </p>
                    ) : null}
                  </CollapsibleContent>
                </Collapsible>
              ) : null}

              {hasEvents ? (
                <Collapsible
                  data-testid="user-menu-events-section"
                  data-user-menu-search-section
                  className="w-full min-w-0 overflow-x-hidden"
                >
                  <hr className={separatorClassName} />
                  <CollapsibleTrigger
                    className={sectionTriggerClassName}
                    data-user-menu-option
                    data-action-id="navigation.user-menu.events.toggle"
                    data-action-kind="interaction"
                    onKeyDown={event =>
                      moveFocusWithArrow(event, 'ArrowDown', eventSearchInputRef.current)
                    }
                  >
                    {labels.events}
                    <ChevronDown aria-hidden="true" className={sectionChevronClassName} />
                  </CollapsibleTrigger>
                  <CollapsibleContent className="overflow-hidden pb-5">
                    {showEventSearch ? (
                      <div className="shrink-0 px-2 pb-1">
                        <div className="relative">
                          <Search className="text-muted-foreground absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2" />
                          <FormControlInput
                            ref={eventSearchInputRef}
                            value={eventSearchQuery}
                            onChange={event => onEventSearchChange(event.target.value)}
                            onKeyDown={handleSearchKeyDown}
                            aria-label={labels.searchEventsPlaceholder}
                            placeholder={labels.searchEventsPlaceholder}
                            className="h-8 w-full pr-8 pl-8 text-xs"
                          />
                          {eventSearchQuery.length > 0 ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={onClearEventSearch}
                              className="text-muted-foreground hover:text-foreground absolute top-1/2 right-1 h-6 w-6 -translate-y-1/2"
                              aria-label={labels.clear}
                              data-action-id="navigation.user-menu.events-search.clear"
                            >
                              <X className="h-3 w-3" />
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    ) : null}
                    <div
                      data-testid="user-menu-events-list"
                      className="max-h-48 min-h-0 overflow-x-hidden overflow-y-auto overscroll-contain"
                    >
                      {events.map((event, index) => (
                        <Link
                          key={event.key}
                          data-user-menu-option
                          to="/event/$id"
                          params={{ id: event.id }}
                          preload="intent"
                          className={optionClassName}
                          onClick={closeMenu}
                          onKeyDown={
                            index === 0
                              ? keyEvent =>
                                  moveFocusWithArrow(
                                    keyEvent,
                                    'ArrowUp',
                                    eventSearchInputRef.current
                                  )
                              : undefined
                          }
                        >
                          <Calendar className="text-muted-foreground h-4 w-4 shrink-0" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm">
                              {event.title || labels.eventFallback}
                            </span>
                            <span className="text-muted-foreground block truncate text-xs">
                              {formatEventMeta(event)}
                            </span>
                          </span>
                        </Link>
                      ))}
                    </div>
                    {showEventSearch && events.length === 0 ? (
                      <p role="status" className={searchStatusClassName}>
                        {labels.searchNoResults}
                      </p>
                    ) : null}
                  </CollapsibleContent>
                </Collapsible>
              ) : null}

              {hasAmendments ? (
                <Collapsible
                  data-testid="user-menu-amendments-section"
                  data-user-menu-search-section
                  className="w-full min-w-0 overflow-x-hidden"
                >
                  <hr className={separatorClassName} />
                  <CollapsibleTrigger
                    className={sectionTriggerClassName}
                    data-user-menu-option
                    data-action-id="navigation.user-menu.amendments.toggle"
                    data-action-kind="interaction"
                    onKeyDown={event =>
                      moveFocusWithArrow(event, 'ArrowDown', amendmentSearchInputRef.current)
                    }
                  >
                    {labels.amendments}
                    <ChevronDown aria-hidden="true" className={sectionChevronClassName} />
                  </CollapsibleTrigger>
                  <CollapsibleContent className="overflow-hidden pb-5">
                    {showAmendmentSearch ? (
                      <div className="shrink-0 px-2 pb-1">
                        <div className="relative">
                          <Search className="text-muted-foreground absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2" />
                          <FormControlInput
                            ref={amendmentSearchInputRef}
                            value={amendmentSearchQuery}
                            onChange={event => onAmendmentSearchChange(event.target.value)}
                            onKeyDown={handleSearchKeyDown}
                            aria-label={labels.searchAmendmentsPlaceholder}
                            placeholder={labels.searchAmendmentsPlaceholder}
                            className="h-8 w-full pr-8 pl-8 text-xs"
                          />
                          {amendmentSearchQuery.length > 0 ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={onClearAmendmentSearch}
                              className="text-muted-foreground hover:text-foreground absolute top-1/2 right-1 h-6 w-6 -translate-y-1/2"
                              aria-label={labels.clear}
                              data-action-id="navigation.user-menu.amendments-search.clear"
                            >
                              <X className="h-3 w-3" />
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    ) : null}
                    <div
                      data-testid="user-menu-amendments-list"
                      className="max-h-48 min-h-0 overflow-x-hidden overflow-y-auto overscroll-contain"
                    >
                      {amendments.map((amendment, index) => (
                        <Link
                          key={amendment.id}
                          data-user-menu-option
                          to="/amendment/$id"
                          params={{ id: amendment.id }}
                          preload="intent"
                          className={optionClassName}
                          onClick={closeMenu}
                          onKeyDown={
                            index === 0
                              ? keyEvent =>
                                  moveFocusWithArrow(
                                    keyEvent,
                                    'ArrowUp',
                                    amendmentSearchInputRef.current
                                  )
                              : undefined
                          }
                        >
                          <FileText className="text-muted-foreground h-4 w-4 shrink-0" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm">
                              {amendment.title || labels.amendmentFallback}
                            </span>
                            <span className="text-muted-foreground block truncate text-xs">
                              {formatAmendmentMeta(amendment)}
                            </span>
                          </span>
                        </Link>
                      ))}
                    </div>
                    {showAmendmentSearch && amendments.length === 0 ? (
                      <p role="status" className={searchStatusClassName}>
                        {labels.searchNoResults}
                      </p>
                    ) : null}
                  </CollapsibleContent>
                </Collapsible>
              ) : null}
            </div>
          ) : null}

          <hr className={separatorClassName} />

          <button
            type="button"
            data-user-menu-option
            onClick={() => {
              closeMenu();
              onLogoutDialogOpenChange(true);
            }}
            data-action-id="navigation.user-menu.logout-dialog.open"
            className={cn(
              optionClassName,
              'shrink-0',
              featureThemeClassName('navigationUserMenuDangerText')
            )}
          >
            <LogOut className="text-muted-foreground mr-2" />
            {labels.logout}
          </button>
        </PopoverContent>
      </Popover>

      <Dialog open={documentationDialogOpen} onOpenChange={setDocumentationDialogOpen}>
        <ScrollableDialogContent className="sm:max-w-lg" onCloseAutoFocus={restoreTriggerFocus}>
          <DialogHeader>
            <DialogTitle>{labels.docs}</DialogTitle>
            <DialogDescription>{labels.docsDialogDescription}</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Link
              to="/onboarding"
              search={{ restart: false }}
              preload="intent"
              className={documentationCardClassName}
              onClick={() => setDocumentationDialogOpen(false)}
            >
              <GraduationCap className="h-6 w-6" />
              <span className="font-medium">{labels.tutorial}</span>
            </Link>
            <Link
              to="/messages"
              search={{ new: 'ai' }}
              preload="intent"
              className={documentationCardClassName}
              onClick={() => setDocumentationDialogOpen(false)}
            >
              <Bot className="h-6 w-6" />
              <span className="font-medium">{labels.aiAssistant}</span>
            </Link>
            <Link
              to={docsHref}
              data-action-id="navigation.user-menu.documentation.open"
              preload="intent"
              className={documentationCardClassName}
              onClick={() => setDocumentationDialogOpen(false)}
            >
              <BookOpen className="h-6 w-6" />
              <span className="font-medium">{labels.documentation}</span>
            </Link>
            <a
              href="https://github.com/polity-live/polity/issues"
              target="_blank"
              rel="noopener noreferrer"
              className={documentationCardClassName}
              onClick={() => setDocumentationDialogOpen(false)}
            >
              <MessageSquareText className="h-6 w-6" />
              <span className="font-medium">{labels.feedback}</span>
            </a>
          </div>
        </ScrollableDialogContent>
      </Dialog>

      <AlertDialog open={logoutDialogOpen} onOpenChange={onLogoutDialogOpenChange}>
        <ScrollableAlertDialogContent onCloseAutoFocus={restoreTriggerFocus}>
          <AlertDialogHeader>
            <AlertDialogTitle>{labels.logout}</AlertDialogTitle>
            <AlertDialogDescription>{labels.logoutConfirm}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{labels.cancel}</AlertDialogCancel>
            <AlertDialogAction
              onClick={onLogout}
              data-action-id="navigation.user-menu.logout.confirm"
            >
              {labels.logout}
            </AlertDialogAction>
          </AlertDialogFooter>
        </ScrollableAlertDialogContent>
      </AlertDialog>
    </>
  );
}

const documentationCardClassName =
  'border-border bg-card text-card-foreground hover:bg-accent focus-visible:ring-ring flex min-h-28 flex-col items-start justify-between gap-4 rounded-lg border p-4 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-offset-2';

function formatEventMeta(event: UserMenuEvent) {
  return [formatEventDate(event.start_date), event.groupName, event.locationName]
    .filter(Boolean)
    .join(' - ');
}

function formatAmendmentMeta(amendment: UserMenuAmendment) {
  return [...new Set([amendment.targetGroupName, amendment.groupName, amendment.eventTitle])]
    .filter(Boolean)
    .join(' - ');
}

function formatEventDate(value: number) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}
