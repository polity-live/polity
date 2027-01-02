import type { ReactNode } from 'react';
import type { Value } from 'platejs';
import type { PlateEditor } from 'platejs/react';
import { Plate } from 'platejs/react';

import { Toolbar } from '@/features/shared/ui/layout/Toolbar';
import { Editor, EditorContainer } from '@/features/shared/ui/ui-platejs/editor';
import { cn } from '@/features/shared/utils/utils';

interface SimpleRichTextEditorViewProps {
  editor: PlateEditor;
  onChange: ({ value }: { value: Value }) => void;
  toolbar: ReactNode;
  placeholder?: string;
  className?: string;
  editorClassName?: string;
  id?: string;
  compact?: boolean;
  ariaLabel?: string;
  disabled?: boolean;
}

export function SimpleRichTextEditorView({
  editor,
  onChange,
  toolbar,
  placeholder,
  className,
  editorClassName,
  id,
  compact,
  ariaLabel,
  disabled,
}: SimpleRichTextEditorViewProps) {
  return (
    <Plate editor={editor} onChange={onChange} readOnly={disabled}>
      <EditorContainer
        data-slot="rich-text-field"
        variant="select"
        className={cn(
          'bg-background flex w-full flex-col overflow-hidden',
          compact ? 'min-h-24 rounded-md border' : 'min-h-40',
          className
        )}
      >
        <div className="bg-muted/20 shrink-0 border-b">
          <div
            className="scrollbar-hide max-w-full overflow-x-auto overflow-y-hidden px-2 py-1"
            inert={disabled}
          >
            <Toolbar className="min-w-max flex-nowrap items-center">{toolbar}</Toolbar>
          </div>
        </div>
        <Editor
          id={id}
          aria-label={ariaLabel}
          aria-disabled={disabled}
          variant="select"
          placeholder={placeholder}
          className={cn('min-h-0 w-full flex-1 text-sm', editorClassName)}
        />
      </EditorContainer>
    </Plate>
  );
}
