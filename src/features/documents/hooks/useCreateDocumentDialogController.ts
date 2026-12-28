import type { KeyboardEvent } from 'react';
import { useRef, useState } from 'react';

interface UseCreateDocumentDialogControllerOptions {
  onCreateDocument: (title: string) => Promise<boolean>;
  isCreating: boolean;
}

export function useCreateDocumentDialogController({
  onCreateDocument,
  isCreating,
}: UseCreateDocumentDialogControllerOptions) {
  const [isOpen, setIsOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [hasError, setHasError] = useState(false);
  const submitting = useRef(false);

  const handleCreate = async () => {
    const submittedTitle = title.trim();
    if (!submittedTitle || isCreating || submitting.current) return;

    submitting.current = true;
    setHasError(false);
    try {
      if (await onCreateDocument(submittedTitle)) {
        setTitle('');
        setIsOpen(false);
      } else {
        setHasError(true);
      }
    } catch {
      setHasError(true);
    } finally {
      submitting.current = false;
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' && !isCreating) {
      void handleCreate();
    }
  };

  return {
    isOpen,
    hasError,
    onCreate: handleCreate,
    onKeyDown: handleKeyDown,
    onOpenChange: setIsOpen,
    onTitleChange: (value: string) => {
      setTitle(value);
      setHasError(false);
    },
    title,
  };
}
