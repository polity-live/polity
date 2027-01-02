import { Button } from '@/features/shared/ui/ui/button';
import { CheckCheck, Ellipsis, Mail } from 'lucide-react';
import { PushNotificationToggle } from '@/features/notifications/ui/push-notification-toggle.tsx';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/features/shared/ui/ui/dropdown-menu';

interface NotificationHeaderProps {
  unreadCount: number;
  onMarkAllAsRead: () => void;
  onMarkAllAsUnread?: () => void;
}

export function NotificationHeader({
  unreadCount,
  onMarkAllAsRead,
  onMarkAllAsUnread,
}: NotificationHeaderProps) {
  const { t } = useTranslation();

  return (
    <>
      <h1 className="sr-only">{t('features.notifications.titleVersion')}</h1>
      <div className="flex max-w-full min-w-0 flex-wrap items-center gap-1.5">
        <PushNotificationToggle variant="minimal" />
        {unreadCount > 0 && (
          <Button
            data-action-id="notifications.header.mark-all.read"
            onClick={onMarkAllAsRead}
            variant="outline"
          >
            <CheckCheck className="size-4" />
            {t('features.notifications.markAllAsRead')}
          </Button>
        )}
        {onMarkAllAsUnread ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild data-action-id="notifications.header.menu.open">
              <Button
                data-action-id="notifications.header.menu.open"
                variant="ghost"
                size="icon"
                aria-label={t('common.actions.more')}
              >
                <Ellipsis className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                data-action-id="notifications.header.mark-all.unread"
                onClick={onMarkAllAsUnread}
              >
                <Mail className="mr-2 h-4 w-4" />
                {t('features.notifications.markAllAsUnread')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
    </>
  );
}
