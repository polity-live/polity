import { ScrollableDialogContent } from '@/features/shared/ui/dialog';
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/features/shared/ui/ui/dialog';
import { Avatar, AvatarFallback, AvatarImage } from '@/features/shared/ui/ui/avatar';
import { SelectionRow, SelectionLabel } from '@/features/shared/ui/dialog/SelectionRow';
import { Conversation } from '../types/message.types';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { Link } from '@tanstack/react-router';

interface GroupMembersDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  conversation?: Conversation;
}

export function GroupMembersDialog({ open, onOpenChange, conversation }: GroupMembersDialogProps) {
  const { t } = useTranslation();
  const conversationName =
    conversation?.group?.name ||
    conversation?.event?.title ||
    conversation?.name ||
    t('features.messages.groupMembers.defaultGroupName');
  const descriptionTemplate = t('features.messages.groupMembers.description', {
    name: '__GROUP_NAME__',
  });
  const [descriptionPrefix, descriptionSuffix] = descriptionTemplate.split('__GROUP_NAME__');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <ScrollableDialogContent desktopSize="selection" data-selection-dialog="">
        <DialogHeader>
          <DialogTitle>{t('features.messages.conversation.participants')}</DialogTitle>
          <DialogDescription>
            {conversation?.group?.id ? (
              <>
                {descriptionPrefix}
                <Link
                  to="/group/$id"
                  params={{ id: conversation.group.id }}
                  className="font-medium underline underline-offset-2"
                >
                  {conversationName}
                </Link>
                {descriptionSuffix}
              </>
            ) : (
              t('features.messages.groupMembers.description', { name: conversationName })
            )}
          </DialogDescription>
        </DialogHeader>
        <div data-selection-results="">
          {conversation?.participants.map(participant => {
            const name =
              [participant.user?.first_name, participant.user?.last_name]
                .filter(Boolean)
                .join(' ') || t('common.labels.unspecifiedUser');
            const detail = participant.user?.handle ? '@' + participant.user.handle : null;
            return (
              <SelectionRow key={participant.id} name={name} detail={detail}>
                <div className="hover:bg-accent flex items-center gap-3 rounded-xl p-2 transition-colors">
                  <Avatar className="h-10 w-10">
                    <AvatarImage src={participant.user?.avatar ?? undefined} />
                    <AvatarFallback>
                      {participant.user?.first_name?.[0]?.toUpperCase() || 'U'}
                    </AvatarFallback>
                  </Avatar>
                  <SelectionLabel name={name} detail={detail} />
                </div>
              </SelectionRow>
            );
          })}
        </div>
      </ScrollableDialogContent>
    </Dialog>
  );
}
