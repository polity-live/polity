import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { AnyPluginConfig, Value } from 'platejs';
import { type CreatePlateEditorOptions, usePlateEditor } from 'platejs/react';

import { richTextToPlainText, toRichTextValue } from '@/features/shared/logic/richText';

interface UseSimpleRichTextEditorControllerOptions {
  value: Value;
  onChange: (value: Value) => void;
  plugins: NonNullable<CreatePlateEditorOptions<Value, AnyPluginConfig>['plugins']>;
  maxLength?: number;
  compact?: boolean;
}

export function useSimpleRichTextEditorController({
  value,
  onChange,
  plugins,
  maxLength,
  compact,
}: UseSimpleRichTextEditorControllerOptions) {
  const normalizedValue = useMemo(() => toRichTextValue(value), [value]);
  const onChangeRef = useRef(onChange);
  const initialValueRef = useRef<Value>(normalizedValue);
  const previousValueKeyRef = useRef(JSON.stringify(normalizedValue));
  const isApplyingExternalValue = useRef(false);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const editor = usePlateEditor({
    plugins,
    value: initialValueRef.current,
  });

  useEffect(() => {
    const nextValueKey = JSON.stringify(normalizedValue);

    if (previousValueKeyRef.current === nextValueKey) {
      return;
    }

    previousValueKeyRef.current = nextValueKey;
    if (compact && !richTextToPlainText(normalizedValue) && !richTextToPlainText(editor.children)) {
      return;
    }

    isApplyingExternalValue.current = true;
    editor.selection = null;
    editor.children = normalizedValue;
    (editor as unknown as { onChange?: () => void }).onChange?.();
    isApplyingExternalValue.current = false;
  }, [compact, editor, normalizedValue]);

  const handleChange = useCallback(
    ({ value: nextValue }: { value: Value }) => {
      if (isApplyingExternalValue.current) return;
      if (maxLength !== undefined && richTextToPlainText(nextValue).length > maxLength) {
        isApplyingExternalValue.current = true;
        editor.tf.setValue(toRichTextValue(previousValueKeyRef.current));
        isApplyingExternalValue.current = false;
        return;
      }

      previousValueKeyRef.current = JSON.stringify(nextValue);
      onChangeRef.current(nextValue);
    },
    [editor, maxLength]
  );

  return {
    editor,
    onChange: handleChange,
  };
}
