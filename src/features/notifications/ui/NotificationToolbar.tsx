import type { ReactNode } from 'react';
import { FeedToolbar } from '@/features/shared/ui/feed';
import { EntitySearchBar } from '@/features/shared/ui/typeahead';

interface NotificationToolbarProps {
  query: string;
  onQueryChange: (value: string) => void;
  placeholder: string;
  actions: ReactNode;
  children: ReactNode;
}

export function NotificationToolbar({
  query,
  onQueryChange,
  placeholder,
  actions,
  children,
}: NotificationToolbarProps) {
  return (
    <FeedToolbar
      data-swipe-lock=""
      className="top-[var(--app-shell-mobile-top-offset,0rem)] mb-1 flex min-w-0 flex-col gap-2 py-2"
    >
      <div data-slot="notification-controls" className="flex min-w-0 flex-wrap items-center gap-2">
        <EntitySearchBar
          searchQuery={query}
          onSearchQueryChange={onQueryChange}
          placeholder={placeholder}
          className="min-w-0 flex-[1_1_15rem]"
        />
        {actions}
      </div>
      {children}
    </FeedToolbar>
  );
}
