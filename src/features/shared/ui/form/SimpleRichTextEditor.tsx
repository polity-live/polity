import type { Value } from 'platejs';

import { useSimpleRichTextEditorController } from '@/features/shared/hooks/useSimpleRichTextEditorController';
import { EditorKit } from '@/features/shared/ui/kit-platejs/editor-kit';
import { FixedToolbarButtons } from '@/features/shared/ui/ui-platejs/fixed-toolbar-buttons';
import { CompactRichTextToolbar, compactRichTextPlugins } from './compact-rich-text';
import { SimpleRichTextEditorView } from './SimpleRichTextEditorView';

const SIMPLE_EDITOR_KIT = EditorKit.filter(
  plugin => plugin.key !== 'fixed-toolbar' && plugin.key !== 'floating-toolbar'
);

interface SimpleRichTextEditorProps {
  value: Value;
  onChange: (value: Value) => void;
  placeholder?: string;
  className?: string;
  editorClassName?: string;
  id?: string;
  compact?: boolean;
  ariaLabel?: string;
  maxLength?: number;
  disabled?: boolean;
}

export function SimpleRichTextEditor({
  value,
  onChange,
  placeholder,
  className,
  editorClassName,
  id,
  compact,
  ariaLabel,
  maxLength,
  disabled,
}: SimpleRichTextEditorProps) {
  const controller = useSimpleRichTextEditorController({
    value,
    onChange,
    plugins: compact ? compactRichTextPlugins : SIMPLE_EDITOR_KIT,
    maxLength,
    compact,
  });

  return (
    <SimpleRichTextEditorView
      placeholder={placeholder}
      className={className}
      editorClassName={editorClassName}
      id={id}
      compact={compact}
      ariaLabel={ariaLabel}
      disabled={disabled}
      toolbar={
        compact ? (
          <CompactRichTextToolbar />
        ) : (
          <FixedToolbarButtons className="min-w-max" showModeToolbarButton={false} />
        )
      }
      {...controller}
    />
  );
}
