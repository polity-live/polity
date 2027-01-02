import { SelectionRow, SelectionLabel } from '@/features/shared/ui/dialog/SelectionRow';
import { Search } from 'lucide-react';

import { useTranslation } from '@/features/shared/hooks/use-translation';
import { ScrollableDialogContent } from '@/features/shared/ui/dialog';
import { FormControlInput } from '@/features/shared/ui/form';
import { Avatar, AvatarFallback, AvatarImage } from '@/features/shared/ui/ui/avatar';
import { Button } from '@/features/shared/ui/ui/button';
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/features/shared/ui/ui/dialog';
import type { useNewConversationDialogController } from '../hooks/useNewConversationDialogController';

type FilteredUser = ReturnType<typeof useNewConversationDialogController>['filteredUsers'][number];

interface NewConversationDialogViewProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUserSelect: (userId: string) => void;
  userSearchQuery: string;
  onUserSearchQueryChange: (query: string) => void;
  filteredUsers: FilteredUser[];
  isTargetedSearch: boolean;
}

export function NewConversationDialogView({
  open,
  onOpenChange,
  onUserSelect,
  userSearchQuery,
  onUserSearchQueryChange,
  filteredUsers,
  isTargetedSearch,
}: NewConversationDialogViewProps) {
  const { t } = useTranslation();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <ScrollableDialogContent desktopSize="selection" data-selection-dialog="">
        <DialogHeader>
          <DialogTitle>{t('features.messages.compose.startNew')}</DialogTitle>
          <DialogDescription className="sr-only">
            {t('features.messages.compose.searchDescription')}
          </DialogDescription>
        </DialogHeader>
        <div data-selection-body="">
          <div className="relative">
            <Search className="text-muted-foreground absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" />
            <FormControlInput
              data-action-id="messages.new-conversation.search.change"
              aria-label={t('features.messages.compose.searchUsersPlaceholder')}
              placeholder={t('features.messages.compose.searchUsersPlaceholder')}
              value={userSearchQuery}
              onChange={event => onUserSearchQueryChange(event.target.value)}
              className="pl-9"
            />
          </div>
          <div data-selection-results="">
            {filteredUsers.length === 0 ? (
              <div className="py-8 text-center">
                <p className="text-muted-foreground">
                  {isTargetedSearch || userSearchQuery
                    ? t('features.messages.compose.noUsersFound')
                    : t('features.messages.compose.startTyping')}
                </p>
              </div>
            ) : (
              filteredUsers.map(searchUser => {
                const name =
                  [searchUser.first_name, searchUser.last_name].filter(Boolean).join(' ') ||
                  t('common.labels.unspecifiedUser');
                const detail = searchUser.handle ? '@' + searchUser.handle : null;
                return (
                  <SelectionRow name={name} detail={detail} key={searchUser.id}>
                    <Button
                      data-action-id="messages.new-conversation.user.select"
                      type="button"
                      variant="ghost"
                      onClick={() => onUserSelect(searchUser.id)}
                      className="h-auto w-full justify-start gap-3 rounded-xl px-2 py-2 text-left whitespace-normal transition-colors"
                    >
                      <Avatar className="h-9 w-9 flex-shrink-0">
                        <AvatarImage src={searchUser.avatar ?? undefined} />
                        <AvatarFallback>
                          {searchUser.first_name?.[0]?.toUpperCase() || 'U'}
                        </AvatarFallback>
                      </Avatar>
                      <SelectionLabel name={name} detail={detail} />
                    </Button>
                  </SelectionRow>
                );
              })
            )}
          </div>
        </div>
      </ScrollableDialogContent>
    </Dialog>
  );
}
