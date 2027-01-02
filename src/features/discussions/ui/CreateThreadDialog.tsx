import { useCreateThreadDialogController } from '../hooks/useCreateThreadDialogController';
import { CreateThreadDialogView } from './CreateThreadDialogView';

interface CreateThreadDialogProps {
  amendmentId: string;
  userId?: string;
  amendmentTitle?: string;
  senderName?: string;
  trigger?: React.RefObject<HTMLButtonElement | null>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreateThread: (
    amendmentId: string,
    title: string,
    description: string,
    userId: string,
    fileId?: string
  ) => Promise<string>;
}

export function CreateThreadDialog({
  amendmentId,
  userId,
  trigger,
  open,
  onOpenChange,
  onCreateThread,
}: CreateThreadDialogProps) {
  return (
    <CreateThreadDialogView
      trigger={trigger}
      open={open}
      onOpenChange={onOpenChange}
      {...useCreateThreadDialogController({
        amendmentId,
        userId,
        onOpenChange,
        onCreateThread,
      })}
    />
  );
}
