import type { Value } from 'platejs';
import { SimpleRichTextEditor } from '@/features/shared/ui/form/SimpleRichTextEditor';

interface MiniPlateEditorProps {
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

export function MiniPlateEditor({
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
}: MiniPlateEditorProps) {
  return (
    <SimpleRichTextEditor
      id={id}
      compact={compact}
      ariaLabel={ariaLabel}
      maxLength={maxLength}
      disabled={disabled}
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      className={className}
      editorClassName={editorClassName}
    />
  );
}
