import { PreviewButton } from '@/features/shared/ui/preview/WorkspacePreview';
import { handleWorkspaceListKeyDown } from '@/features/shared/ui/preview/list-keyboard';
import type { MouseEvent } from 'react';
import {
  featureThemeClassName,
  getSemanticToneClasses,
  type SemanticTone,
} from '@/features/shared/theme';
import { BadgeControl } from '@/features/shared/ui/status';
import { Avatar, AvatarFallback, AvatarImage } from '@/features/shared/ui/ui/avatar';
import { Button } from '@/features/shared/ui/ui/button';
import { Card, CardContent } from '@/features/shared/ui/ui/card';
import { LinkSurface } from '@/features/shared/ui/navigation/LinkSurface.tsx';
import { SmartLink, isPlainLeftClick } from '@/features/shared/ui/navigation/SmartLink.tsx';
import {
  CalendarDays,
  EyeOff,
  FileText,
  Mail,
  MailOpen,
  Newspaper,
  RotateCcw,
  Trash2,
  Users,
} from 'lucide-react';
import { cn } from '@/features/shared/utils/utils';
import type { Notification, NotificationType } from '../types/notification.types';
import { getNotificationIcon } from '../utils/notificationConstants';
import { localizeNotificationItemCopy } from '../logic/localizeNotificationCopy';
import {
  formatTime as formatNotificationTime,
  getDisplayName,
  getNotificationNavigationHref,
  isNotificationRead,
} from '../logic/notificationHelpers';
import {
  useTranslation,
  translate as translateText,
} from '@/features/shared/hooks/use-translation';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/features/shared/ui/ui/alert-dialog';
import { resolveAppTutorialFixtureValue } from '@/features/app-tutorial/fixture-copy';

type NotificationEntity =
  | NonNullable<Notification['recipient_group']>
  | NonNullable<Notification['recipient_event']>
  | NonNullable<Notification['recipient_amendment']>
  | NonNullable<Notification['recipient_blog']>
  | NonNullable<Notification['on_behalf_of_group']>
  | NonNullable<Notification['on_behalf_of_event']>
  | NonNullable<Notification['on_behalf_of_amendment']>
  | NonNullable<Notification['on_behalf_of_blog']>;

interface NotificationItemProps {
  notification: Notification;
  onNotificationClick: (notification: Notification) => void | Promise<void>;
  onMarkAsRead?: (notification: Notification, e: MouseEvent) => void | Promise<void>;
  onToggleRead?: (notification: Notification, e: MouseEvent) => void | Promise<void>;
  onDeleteNotification?: (notificationId: string, e: MouseEvent) => void | Promise<void>;
  onRestoreNotification?: (notificationId: string, e: MouseEvent) => void | Promise<void>;
  onPurgeNotification?: (notificationId: string, e: MouseEvent) => void | Promise<void>;
  onDeleteForEveryone?: (notificationId: string) => void | Promise<void>;
  canDeleteForEveryone?: boolean;
  formatTime?: (date: string | number) => string;
  mode?: 'global' | 'entity' | 'trash';
  showRecipientBadge?: boolean;
}

function getEntityLabel(entity: NotificationEntity | null | undefined) {
  if (!entity) {
    return translateText('generated.inline.0119_entity_c7fb3177');
  }

  if ('name' in entity && entity.name) {
    return entity.name;
  }

  if ('title' in entity && entity.title) {
    return entity.title;
  }

  return translateText('generated.inline.0119_entity_c7fb3177');
}

function getEntityInitial(entity: NotificationEntity | null | undefined) {
  return getEntityLabel(entity)[0].toUpperCase();
}

function getEntityImage(entity: NotificationEntity) {
  return entity.image_url;
}

function getEntityType(notification: Notification, entity: NotificationEntity | null) {
  if (!entity) return null;
  if (entity === notification.recipient_group || entity === notification.on_behalf_of_group)
    return 'group';
  if (entity === notification.recipient_event || entity === notification.on_behalf_of_event)
    return 'event';
  if (entity === notification.recipient_amendment || entity === notification.on_behalf_of_amendment)
    return 'amendment';
  return 'blog';
}

function getEntityHref(notification: Notification, entity: NotificationEntity | null) {
  return entity?.id ? '/' + getEntityType(notification, entity) + '/' + entity.id : null;
}

function getRecipientEntity(notification: Notification) {
  return (
    notification.recipient_group ||
    notification.recipient_event ||
    notification.recipient_amendment ||
    notification.recipient_blog ||
    null
  );
}

function getOnBehalfEntity(notification: Notification) {
  return (
    notification.on_behalf_of_group ||
    notification.on_behalf_of_event ||
    notification.on_behalf_of_amendment ||
    notification.on_behalf_of_blog ||
    null
  );
}

function getNotificationTone(type: NotificationType): SemanticTone {
  if (type.includes('rejected') || type.includes('declined') || type.includes('removed')) {
    return 'danger';
  }

  if (type.includes('deleted') || type.includes('cancelled') || type.includes('failed')) {
    return 'danger';
  }

  if (type.includes('approved') || type.includes('accepted') || type.includes('confirmed')) {
    return 'success';
  }

  if (type.includes('completed') || type.includes('succeeded') || type.includes('promoted')) {
    return 'success';
  }

  if (type.includes('required') || type.includes('due_soon') || type.includes('ending_soon')) {
    return 'warning';
  }

  if (type.includes('overdue') || type.includes('recalculation')) {
    return 'warning';
  }

  if (type.includes('vote') || type.includes('election')) {
    return 'accent';
  }

  if (type.includes('request') || type.includes('invite') || type.includes('assigned')) {
    return 'info';
  }

  return 'neutral';
}

function UserMeta({
  user,
  linkAfterName = false,
}: {
  user: Notification['sender'] | Notification['related_user'];
  linkAfterName?: boolean;
}) {
  if (!user) {
    return null;
  }

  const userName = getDisplayName(user);
  const avatar = (
    <Avatar className="h-5 w-5 shrink-0">
      <AvatarImage src={user.avatar ?? undefined} />
      <AvatarFallback className={featureThemeClassName('agendaAccreditationSectionThemedText')}>
        {userName[0].toUpperCase()}
      </AvatarFallback>
    </Avatar>
  );
  const name = user.id ? (
    <SmartLink
      data-action-id="notifications.item.navigate.user-name"
      href={`/user/${user.id}`}
      className="hover:text-primary truncate font-medium hover:underline"
    >
      {userName}
    </SmartLink>
  ) : (
    <span className="truncate font-medium">{userName}</span>
  );

  if (!user.id) {
    return linkAfterName ? (
      <>
        {name}
        {avatar}
      </>
    ) : (
      <>
        {avatar}
        {name}
      </>
    );
  }

  const linkedAvatar = (
    <SmartLink
      data-action-id="notifications.item.navigate.user-avatar"
      href={`/user/${user.id}`}
      aria-label={userName}
      className="shrink-0"
    >
      <Avatar className="hover:ring-primary h-5 w-5 hover:ring-1">
        <AvatarImage src={user.avatar ?? undefined} />
        <AvatarFallback className={featureThemeClassName('agendaAccreditationSectionThemedText')}>
          {userName[0].toUpperCase()}
        </AvatarFallback>
      </Avatar>
    </SmartLink>
  );

  return linkAfterName ? (
    <>
      {name}
      {linkedAvatar}
    </>
  ) : (
    <>
      {linkedAvatar}
      {name}
    </>
  );
}

function EntityMeta({
  notification,
  entity,
}: {
  notification: Notification;
  entity: NotificationEntity;
}) {
  const href = getEntityHref(notification, entity);
  const label = getEntityLabel(entity);
  const avatar = (
    <Avatar
      data-entity-mark={getEntityType(notification, entity) ?? undefined}
      className="h-5 w-5 shrink-0"
    >
      <AvatarImage src={getEntityImage(entity) ?? undefined} />
      <AvatarFallback className="text-[10px] font-semibold text-inherit">
        {getEntityInitial(entity)}
      </AvatarFallback>
    </Avatar>
  );

  return (
    <>
      {href ? (
        <SmartLink
          data-action-id="notifications.item.navigate.entity-avatar"
          href={href}
          aria-label={label}
          className="shrink-0"
        >
          {avatar}
        </SmartLink>
      ) : (
        avatar
      )}
      {href ? (
        <SmartLink
          data-action-id="notifications.item.navigate.entity-name"
          href={href}
          className="hover:text-primary truncate font-medium hover:underline"
        >
          {label}
        </SmartLink>
      ) : (
        <span className="truncate font-medium">{label}</span>
      )}
    </>
  );
}

export function NotificationItem({
  notification: sourceNotification,
  onNotificationClick,
  onMarkAsRead,
  onToggleRead,
  onDeleteNotification,
  onRestoreNotification,
  onPurgeNotification,
  onDeleteForEveryone,
  canDeleteForEveryone = false,
  formatTime = formatNotificationTime,
  mode = 'global',
  showRecipientBadge = true,
}: NotificationItemProps) {
  const { t, language } = useTranslation();
  const tutorialRunId = (sourceNotification as Notification & { tutorial_run_id?: string | null })
    .tutorial_run_id;
  const notification = resolveAppTutorialFixtureValue(sourceNotification, {
    tutorialRunId,
    language,
  });
  const Icon = getNotificationIcon(notification.type as NotificationType);
  const iconTone = getSemanticToneClasses(
    getNotificationTone(notification.type as NotificationType)
  );
  const notificationHref = getNotificationNavigationHref(notification);
  const recipientEntity = getRecipientEntity(notification);
  const onBehalfEntity = getOnBehalfEntity(notification);
  const contextEntity = onBehalfEntity || recipientEntity;
  const recipient = recipientEntity || onBehalfEntity;
  const entityType = getEntityType(notification, recipient);
  const RecipientIcon =
    entityType === 'event'
      ? CalendarDays
      : entityType === 'amendment'
        ? FileText
        : entityType === 'blog'
          ? Newspaper
          : Users;
  const hasRelatedUser = Boolean(notification.related_user);
  const hasDuplicateActor =
    Boolean(notification.sender?.id) &&
    notification.sender?.id === notification.related_user?.id &&
    Boolean(contextEntity);
  const actorEntity = hasDuplicateActor ? contextEntity : onBehalfEntity;
  // A linked recipient in the byline already names the destination.
  const alreadyNamed =
    recipient?.id &&
    getEntityHref(notification, recipient) === getEntityHref(notification, actorEntity);
  const isRead = isNotificationRead(notification);
  const senderName = getDisplayName(notification.sender ?? notification.related_user);
  const { title, message } = localizeNotificationItemCopy(notification, language, {
    senderName,
    paymentDescription: t('common.creationFinalization.entities.payment'),
  });
  const showDeleteForEveryone =
    mode !== 'trash' && Boolean(onDeleteForEveryone) && canDeleteForEveryone;
  const isTutorialNotification = Boolean(
    (notification as Notification & { tutorial_run_id?: string | null }).tutorial_run_id
  );

  const cardContent = (
    <CardContent className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-1 px-1 py-4 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-x-4 sm:px-2">
      <div
        data-entity-mark={entityType ?? undefined}
        className={cn(
          'mt-0.5 grid size-9 shrink-0 place-items-center rounded-full sm:size-10',
          iconTone.surface
        )}
      >
        <Icon className="size-4" />
      </div>

      <div className="min-w-0 space-y-1 [overflow-wrap:anywhere]">
        {notification.sender || notification.related_user || onBehalfEntity ? (
          <div className="text-muted-foreground flex items-center gap-1.5 text-xs">
            {hasDuplicateActor && contextEntity ? (
              <>
                <UserMeta user={notification.sender} />
                <span className="shrink-0">→</span>
                <EntityMeta notification={notification} entity={contextEntity} />
              </>
            ) : (
              <>
                <UserMeta user={notification.sender} />
                {notification.sender && onBehalfEntity ? (
                  <span className="shrink-0">{t('features.notifications.item.for')}</span>
                ) : null}
                {onBehalfEntity ? (
                  <EntityMeta notification={notification} entity={onBehalfEntity} />
                ) : null}
                {(notification.sender || onBehalfEntity) && hasRelatedUser ? (
                  <span className="shrink-0">→</span>
                ) : null}
                {hasRelatedUser ? (
                  <UserMeta user={notification.related_user} linkAfterName />
                ) : null}
              </>
            )}
          </div>
        ) : null}

        <div className="flex items-start gap-2">
          <div className="flex min-w-0 flex-col gap-1">
            <p
              className={cn(
                'text-base leading-snug tracking-tight',
                !isRead ? 'font-bold' : 'font-medium'
              )}
            >
              {title}
            </p>
            {showRecipientBadge && recipient && !alreadyNamed ? (
              <BadgeControl
                variant="outline"
                className="text-muted-foreground w-fit max-w-full truncate border-0 bg-transparent px-0"
              >
                <RecipientIcon className="mr-1 size-3 shrink-0" />
                <span className="truncate">{getEntityLabel(recipient)}</span>
              </BadgeControl>
            ) : null}
          </div>
          {!isRead ? (
            <BadgeControl
              tone="success"
              size="xs"
              shape="rounded"
              textStyle="mono"
              textTransform="uppercase"
              className="mt-0.5 shrink-0 border-0 font-medium shadow-none"
            >
              {t('features.notifications.item.new')}
            </BadgeControl>
          ) : null}
        </div>

        <p className="text-muted-foreground line-clamp-2 text-sm leading-5">{message}</p>
      </div>
      <div
        data-slot="notification-actions"
        className="col-span-full flex flex-wrap items-center justify-between gap-x-2 gap-y-1 sm:col-span-1 sm:flex-col sm:items-end sm:gap-y-2 sm:pt-0.5"
      >
        <p className="text-muted-foreground text-xs tabular-nums">
          {formatTime(notification.created_at)}
        </p>
        <div className="ml-auto flex items-center">
          {notificationHref && mode !== 'trash' ? (
            <PreviewButton href={notificationHref} className="h-7 w-7" />
          ) : null}
          {mode !== 'trash' && (onToggleRead || (!isRead && onMarkAsRead)) ? (
            <Button
              data-action-id="notifications.item.toggle.read-state"
              data-tutorial-anchor={
                isTutorialNotification ? 'tutorial-notification-read' : undefined
              }
              variant="ghost"
              size="icon"
              className="size-9 shrink-0"
              aria-label={t(
                isRead
                  ? 'features.notifications.item.markUnread'
                  : 'features.notifications.actions.markRead'
              )}
              title={t(
                isRead
                  ? 'features.notifications.item.markUnread'
                  : 'features.notifications.actions.markRead'
              )}
              onClick={e => {
                e.preventDefault();
                e.stopPropagation();
                void (onToggleRead ?? onMarkAsRead)?.(notification, e);
              }}
            >
              {isRead ? <Mail className="h-3.5 w-3.5" /> : <MailOpen className="h-3.5 w-3.5" />}
            </Button>
          ) : null}
          {mode === 'trash' && onRestoreNotification ? (
            <Button
              data-action-id="notifications.item.restore.from-trash"
              variant="ghost"
              size="icon"
              className="size-9 shrink-0"
              aria-label={t('features.notifications.item.restore')}
              title={t('features.notifications.item.restore')}
              onClick={e => void onRestoreNotification(notification.id, e)}
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </Button>
          ) : null}
          {mode === 'trash' && onPurgeNotification ? (
            <Button
              data-action-id="notifications.item.purge.permanently"
              variant="ghost"
              size="icon"
              className="text-destructive size-9 shrink-0"
              aria-label={t('features.notifications.item.removePermanently')}
              title={t('features.notifications.item.removePermanently')}
              onClick={e => void onPurgeNotification(notification.id, e)}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          ) : null}
          {mode !== 'trash' && onDeleteNotification ? (
            <Button
              data-action-id="notifications.item.hide.for-me"
              variant="ghost"
              size="icon"
              className="size-9 shrink-0"
              aria-label={t('features.notifications.item.hideForMe')}
              title={t('features.notifications.item.hideForMe')}
              onClick={e => {
                e.preventDefault();
                e.stopPropagation();
                void onDeleteNotification(notification.id, e);
              }}
            >
              <EyeOff className="size-4" />
            </Button>
          ) : null}
          {showDeleteForEveryone ? (
            <AlertDialog>
              <AlertDialogTrigger
                asChild
                data-action-id="notifications.item.delete-for-everyone.open"
              >
                <Button
                  data-action-id="notifications.item.delete-for-everyone.open"
                  variant="ghost"
                  size="icon"
                  className="text-destructive size-9 shrink-0"
                  aria-label={t('features.notifications.item.deleteForEveryone')}
                  title={t('features.notifications.item.deleteForEveryone')}
                  onClick={e => {
                    e.stopPropagation();
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>
                    {t('features.notifications.globalDelete.title')}
                  </AlertDialogTitle>
                  <AlertDialogDescription>
                    {t('features.notifications.globalDelete.description', {
                      entity: getEntityLabel(recipientEntity),
                    })}
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>{t('common.actions.cancel')}</AlertDialogCancel>
                  <AlertDialogAction
                    data-action-id="notifications.item.delete-for-everyone.confirm"
                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                    onClick={() => void onDeleteForEveryone?.(notification.id)}
                  >
                    {t('features.notifications.item.deleteForEveryone')}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          ) : null}
        </div>
      </div>
    </CardContent>
  );

  const cardClassName = cn(
    'bg-transparent cursor-pointer rounded-none border-0 border-b border-border/60 shadow-none transition-colors hover:bg-muted/40'
  );

  if (notificationHref) {
    return (
      <Card
        data-workspace-row
        data-slot="notification-card"
        data-notification-id={notification.id}
        data-read={isRead}
        onKeyDown={handleWorkspaceListKeyDown}
        data-mode={mode}
        data-tutorial-anchor={
          isTutorialNotification ? 'tutorial-membership-notification' : undefined
        }
        className={cardClassName}
      >
        <LinkSurface
          data-action-id="notifications.item.open.linked"
          data-workspace-open
          href={notificationHref}
          mode="overlay"
          label={title ?? t('common.entities.notification')}
          onClick={event => {
            if (!isPlainLeftClick(event)) {
              return;
            }

            event.preventDefault();
            void onNotificationClick(notification);
          }}
        >
          {cardContent}
        </LinkSurface>
      </Card>
    );
  }

  return (
    <Card
      data-workspace-row
      data-workspace-open
      role="button"
      tabIndex={0}
      data-action-id="notifications.item.open.unlinked"
      data-slot="notification-card"
      data-notification-id={notification.id}
      data-read={isRead}
      onKeyDown={event => {
        handleWorkspaceListKeyDown(event);
        if (
          !event.defaultPrevented &&
          event.target === event.currentTarget &&
          (event.key === 'Enter' || event.key === ' ')
        ) {
          event.preventDefault();
          void onNotificationClick(notification);
        }
      }}
      data-mode={mode}
      data-tutorial-anchor={isTutorialNotification ? 'tutorial-membership-notification' : undefined}
      className={cardClassName}
      onClick={event => {
        // Portal events from the delete dialog also bubble through the React tree.
        if (event.currentTarget.contains(event.target as Node))
          void onNotificationClick(notification);
      }}
    >
      {cardContent}
    </Card>
  );
}
