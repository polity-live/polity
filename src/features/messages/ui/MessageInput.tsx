import { Conversation } from '../types/message.types';

interface MessageInputProps {
  conversation: Conversation;
  onSendMessage: (content: string, contextJson: string) => Promise<boolean>;
}
import { useMessageInputController } from './useMessageInputController';
import { MessageInputView } from './MessageInputView';

export function MessageInput({ conversation, onSendMessage }: MessageInputProps) {
  const viewProps = useMessageInputController({ conversation, onSendMessage });

  if (!viewProps) {
    return null;
  }

  return <MessageInputView {...viewProps} />;
}
