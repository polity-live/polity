import { ScrollableDialogContent } from '@/features/shared/ui/dialog';
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/features/shared/ui/ui/dialog';
import { Button } from '@/features/shared/ui/ui/button';
import { useTranslation } from '@/features/shared/hooks/use-translation';

interface DeleteConversationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  isCancelRequest?: boolean;
}

export function DeleteConversationDialog({
  open,
  onOpenChange,
  onConfirm,
  isCancelRequest = false,
}: DeleteConversationDialogProps) {
  const { t } = useTranslation();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <ScrollableDialogContent desktopSize="short">
        <DialogHeader>
          <DialogTitle>
            {t(
              isCancelRequest
                ? 'features.messages.conversation.cancelRequest'
                : 'features.messages.conversation.delete'
            )}
          </DialogTitle>
          <DialogDescription>
            {t(
              isCancelRequest
                ? 'features.messages.conversation.cancelRequestConfirm'
                : 'features.messages.conversation.deleteConfirm'
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="flex justify-end gap-2 pt-4">
          <Button
            data-action-id="messages.conversation.delete.cancel"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            {t('common.actions.cancel')}
          </Button>
          <Button
            data-action-id="messages.conversation.delete.confirm"
            variant="destructive"
            onClick={() => {
              onConfirm();
              onOpenChange(false);
            }}
          >
            {t('common.actions.delete')}
          </Button>
        </div>
      </ScrollableDialogContent>
    </Dialog>
  );
}
