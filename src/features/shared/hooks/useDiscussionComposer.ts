import { useLayoutEffect, useState, useRef, type KeyboardEvent } from 'react';

/** A composer replaces the thread action, but leaves the reply toggle mounted.
 * Restore focus only if the closing editor actually had focus. */
export function useDiscussionComposer(open: boolean, busy: boolean, close: () => void) {
  const trigger = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const [draft, setDraft] = useState('');
  const wasOpen = useRef(false);

  useLayoutEffect(() => {
    if (open) {
      field.current?.focus();
      // A remounted comment field consumes the dismissed draft on first render.
      setDraft('');
    } else if (wasOpen.current && document.activeElement === document.body) {
      trigger.current?.focus({ preventScroll: true });
    }
    wasOpen.current = open;
  }, [open]);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Escape' || event.defaultPrevented || event.nativeEvent.isComposing || busy)
      return;
    event.preventDefault();
    event.stopPropagation();
    setDraft(field.current?.value ?? '');
    close();
  }

  return { trigger, field, onKeyDown, draft };
}
