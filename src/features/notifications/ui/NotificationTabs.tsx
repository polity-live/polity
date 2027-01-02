import type { NotificationTab } from '../hooks/useNotificationsPage';
import { revealSelectedItem } from '@/features/shared/ui/navigation/revealSelectedItem';
import { BadgeControl } from '@/features/shared/ui/status';
import { TabsTrigger } from '@/features/shared/ui/ui/tabs';
import { ScrollableTabsList } from '@/features/shared/ui/navigation';
import { useTranslation } from '@/features/shared/hooks/use-translation';

interface NotificationTabsProps {
  selectedTab?: NotificationTab;
  allCount: number;
  unreadCount: number;
  personalCount: number;
  entityCount: number;
  trashCount: number;
}

export function NotificationTabs({
  selectedTab,
  allCount,
  unreadCount,
  personalCount,
  entityCount,
  trashCount,
}: NotificationTabsProps) {
  const { t } = useTranslation();

  return (
    <ScrollableTabsList data-horizontal-rail="" className="w-fit max-w-full">
      <TabsTrigger
        ref={selectedTab === 'all' ? revealSelectedItem : undefined}
        data-action-id="notifications.tabs.select.all"
        value="all"
      >
        {t('features.notifications.filters.all')}
        <BadgeControl variant="secondary" className="ml-2">
          {allCount}
        </BadgeControl>
      </TabsTrigger>
      <TabsTrigger
        ref={selectedTab === 'unread' ? revealSelectedItem : undefined}
        data-action-id="notifications.tabs.select.unread"
        value="unread"
      >
        {t('features.notifications.filters.unread')}
        {unreadCount > 0 && (
          <BadgeControl variant="default" className="ml-2">
            {unreadCount}
          </BadgeControl>
        )}
      </TabsTrigger>
      <TabsTrigger
        ref={selectedTab === 'read' ? revealSelectedItem : undefined}
        data-action-id="notifications.tabs.select.read"
        value="read"
      >
        {t('features.notifications.filters.read')}
      </TabsTrigger>
      <TabsTrigger
        ref={selectedTab === 'personal' ? revealSelectedItem : undefined}
        data-action-id="notifications.tabs.select.personal"
        value="personal"
      >
        {t('features.notifications.filters.personal')}
        <BadgeControl variant="secondary" className="ml-2">
          {personalCount}
        </BadgeControl>
      </TabsTrigger>
      <TabsTrigger
        ref={selectedTab === 'entity' ? revealSelectedItem : undefined}
        data-action-id="notifications.tabs.select.entity"
        value="entity"
      >
        {t('features.notifications.filters.entity')}
        <BadgeControl variant="secondary" className="ml-2">
          {entityCount}
        </BadgeControl>
      </TabsTrigger>
      <TabsTrigger
        ref={selectedTab === 'trash' ? revealSelectedItem : undefined}
        data-action-id="notifications.tabs.select.trash"
        value="trash"
      >
        {t('features.notifications.filters.trash')}
        {trashCount > 0 ? (
          <BadgeControl variant="secondary" className="ml-2">
            {trashCount}
          </BadgeControl>
        ) : null}
      </TabsTrigger>
    </ScrollableTabsList>
  );
}
