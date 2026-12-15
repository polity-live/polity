import { useId, useMemo } from 'react';
import { useSimpleRichTextEditorController } from '@/features/shared/hooks/useSimpleRichTextEditorController';
import { richTextToPlainText, toRichTextValue } from '@/features/shared/logic/richText';
import { CompactRichTextToolbar, compactRichTextPlugins } from './compact-rich-text';
import { FormControlLabel } from './FormControls';
import { SimpleRichTextEditorView } from './SimpleRichTextEditorView';

interface DescriptionEditorProps {
  id?: string;
  label?: string;
  ariaLabel?: string;
  value: unknown;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  maxLength?: number;
  disabled?: boolean;
}

export function DescriptionEditor({
  id,
  label,
  ariaLabel,
  value,
  onChange,
  placeholder,
  className,
  maxLength,
  disabled,
}: DescriptionEditorProps) {
  const generatedId = useId();
  const editorId = id ?? generatedId;
  const content = useMemo(() => toRichTextValue(value), [value]);
  const controller = useSimpleRichTextEditorController({
    value: content,
    onChange: next => {
      const text = richTextToPlainText(next);
      onChange(text ? JSON.stringify(next) : '');
    },
    plugins: compactRichTextPlugins,
    maxLength,
    compact: true,
  });

  const editor = (
    <SimpleRichTextEditorView
      compact
      id={editorId}
      ariaLabel={ariaLabel ?? label}
      placeholder={placeholder}
      className={className}
      disabled={disabled}
      toolbar={<CompactRichTextToolbar />}
      {...controller}
    />
  );
  return label ? (
    <div className="space-y-2">
      <FormControlLabel htmlFor={editorId}>{label}</FormControlLabel>
      {editor}
    </div>
  ) : (
    editor
  );
}
