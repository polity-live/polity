import * as React from 'react';
import TextareaAutosize, { type TextareaAutosizeProps } from 'react-textarea-autosize';
import { useTranslation } from 'react-i18next';

import type { TEquationElement } from 'platejs';
import type { PlateElementProps } from 'platejs/react';

import { useEquationElement, useEquationInput } from '@platejs/math/react';
import { BlockSelectionPlugin } from '@platejs/selection/react';
import { CornerDownLeftIcon, RadicalIcon } from 'lucide-react';
import {
  createPrimitiveComponent,
  PlateElement,
  useEditorRef,
  useEditorSelector,
  useElement,
  useReadOnly,
  useSelected,
} from 'platejs/react';

import { Button } from '@/features/shared/ui/ui/button.tsx';
import { Popover, PopoverContent, PopoverTrigger } from '@/features/shared/ui/ui/popover.tsx';
import { cn } from '@/features/shared/utils/utils.ts';

export function EquationElement(props: PlateElementProps<TEquationElement>) {
  const selected = useSelected();
  const readOnly = useReadOnly();
  const Trigger = readOnly ? 'div' : 'button';
  const [open, setOpen] = React.useState(selected);
  const katexRef = React.useRef<HTMLDivElement | null>(null);
  const { t } = useTranslation();

  useEquationElement({
    element: props.element,
    katexRef: katexRef,
    options: {
      displayMode: true,
      errorColor: '#cc0000',
      fleqn: false,
      leqno: false,
      macros: { '\\f': '#1f(#2)' },
      output: 'htmlAndMathml',
      strict: 'warn',
      throwOnError: false,
      trust: false,
    },
  });

  return (
    <PlateElement className="my-1" {...props}>
      <Popover open={!readOnly && open} onOpenChange={setOpen} modal={false}>
        <PopoverTrigger asChild>
          <Trigger
            type={readOnly ? undefined : 'button'}
            className={cn(
              'group data-[selected=true]:bg-primary/10 flex w-full items-center justify-center rounded-sm select-none',
              !readOnly && 'hover:bg-primary/10 cursor-pointer',
              props.element.texExpression.length === 0 ? 'bg-muted p-3 pr-9' : 'px-2 py-1'
            )}
            data-selected={selected}
            contentEditable={false}
          >
            {props.element.texExpression.length > 0 ? (
              <span ref={katexRef} />
            ) : (
              <span className="text-muted-foreground flex h-7 w-full items-center gap-2 text-sm whitespace-nowrap">
                <RadicalIcon className="text-muted-foreground/80 size-6" />
                <span>{t('plateJs.equation.addTex')}</span>
              </span>
            )}
          </Trigger>
        </PopoverTrigger>

        <EquationPopoverContent
          open={!readOnly && open}
          placeholder={t('plateJs.equation.placeholder.complex')}
          isInline={false}
          setOpen={setOpen}
        />
      </Popover>

      {props.children}
    </PlateElement>
  );
}

export function InlineEquationElement(props: PlateElementProps<TEquationElement>) {
  const element = props.element;
  const katexRef = React.useRef<HTMLDivElement | null>(null);
  const selected = useSelected();
  const readOnly = useReadOnly();
  const Trigger = readOnly ? 'div' : 'button';
  const isCollapsed = useEditorSelector(editor => editor.api.isCollapsed(), []);
  const [open, setOpen] = React.useState(selected && isCollapsed);
  const { t } = useTranslation();

  React.useEffect(() => {
    if (selected && isCollapsed) {
      setOpen(true);
    }
  }, [selected, isCollapsed]);

  useEquationElement({
    element,
    katexRef: katexRef,
    options: {
      displayMode: true,
      errorColor: '#cc0000',
      fleqn: false,
      leqno: false,
      macros: { '\\f': '#1f(#2)' },
      output: 'htmlAndMathml',
      strict: 'warn',
      throwOnError: false,
      trust: false,
    },
  });

  return (
    <PlateElement
      {...props}
      className={cn('mx-1 inline-block rounded-sm select-none [&_.katex-display]:my-0!')}
    >
      <Popover open={!readOnly && open} onOpenChange={setOpen} modal={false}>
        <PopoverTrigger asChild>
          <Trigger
            type={readOnly ? undefined : 'button'}
            className={cn(
              'after:absolute after:inset-0 after:-top-0.5 after:-left-1 after:z-1 after:h-[calc(100%)+4px] after:w-[calc(100%+8px)] after:rounded-sm after:content-[""]',
              'h-6',
              ((element.texExpression.length > 0 && open) || selected) && 'after:bg-brand/15',
              element.texExpression.length === 0 && 'text-muted-foreground after:bg-neutral-500/10'
            )}
            contentEditable={false}
          >
            <span
              ref={katexRef}
              className={cn(
                element.texExpression.length === 0 && 'hidden',
                'font-mono leading-none'
              )}
            />
            {element.texExpression.length === 0 && (
              <span>
                <RadicalIcon className="mr-1 inline-block h-[19px] w-4 py-[1.5px] align-text-bottom" />
                {t('plateJs.equation.newEquation')}
              </span>
            )}
          </Trigger>
        </PopoverTrigger>

        <EquationPopoverContent
          className="my-auto"
          open={!readOnly && open}
          placeholder={t('plateJs.equation.placeholder.simple')}
          setOpen={setOpen}
          isInline
        />
      </Popover>

      {props.children}
    </PlateElement>
  );
}

const EquationInput = createPrimitiveComponent(TextareaAutosize)({
  propsHook: useEquationInput,
});

const EquationPopoverContent = ({
  className,
  isInline,
  open,
  setOpen,
  ...props
}: {
  isInline: boolean;
  open: boolean;
  setOpen: (open: boolean) => void;
} & TextareaAutosizeProps) => {
  const editor = useEditorRef();
  const readOnly = useReadOnly();
  const element = useElement<TEquationElement>();
  const { t } = useTranslation();

  React.useEffect(() => {
    if (isInline && open) {
      setOpen(true);
    }
  }, [isInline, open, setOpen]);

  if (readOnly) return null;

  const onClose = () => {
    setOpen(false);

    if (isInline) {
      editor.tf.select(element, { focus: true, next: true });
    } else {
      editor.getApi(BlockSelectionPlugin).blockSelection.set(element.id as string);
    }
  };

  return (
    <PopoverContent
      className="flex gap-2"
      onEscapeKeyDown={e => {
        e.preventDefault();
      }}
      contentEditable={false}
    >
      <EquationInput
        className={cn('max-h-[50vh] grow resize-none p-2 text-sm', className)}
        state={{ isInline, open, onClose }}
        autoFocus
        {...props}
      />

      <Button variant="secondary" className="px-3" onClick={onClose}>
        {t('plateJs.equation.done')} <CornerDownLeftIcon className="size-3.5" />
      </Button>
    </PopoverContent>
  );
};
