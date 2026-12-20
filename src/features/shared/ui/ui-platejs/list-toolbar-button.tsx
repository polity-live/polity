import * as React from 'react';

import { ListStyleType, someList, toggleList } from '@platejs/list';
import { useIndentTodoToolBarButton, useIndentTodoToolBarButtonState } from '@platejs/list/react';
import { List, ListOrdered, ListTodoIcon } from 'lucide-react';
import { useEditorRef, useEditorSelector } from 'platejs/react';
import { useTranslation } from 'react-i18next';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/features/shared/ui/ui/dropdown-menu.tsx';

import {
  ToolbarButton,
  ToolbarSplitButton,
  ToolbarSplitButtonPrimary,
  ToolbarSplitButtonSecondary,
} from '@/features/shared/ui/layout';

export function BulletedListToolbarButton({ compact = false }: { compact?: boolean } = {}) {
  const editor = useEditorRef();
  const { t } = useTranslation();
  const [open, setOpen] = React.useState(false);

  const pressed = useEditorSelector(
    editor => someList(editor, [ListStyleType.Disc, ListStyleType.Circle, ListStyleType.Square]),
    []
  );

  if (compact) {
    return (
      <ToolbarButton
        data-action-id="forms.compact-rich-text.toggle.bulleted-list"
        tooltip={t('plateJs.toolbar.bulletedList')}
        pressed={pressed}
        onClick={() => toggleList(editor, { listStyleType: ListStyleType.Disc })}
      >
        <List className="size-4" />
      </ToolbarButton>
    );
  }

  return (
    <ToolbarSplitButton pressed={open}>
      <ToolbarSplitButtonPrimary
        aria-label={t('plateJs.toolbar.bulletedList')}
        className="data-[state=on]:bg-success data-[state=on]:text-success-foreground"
        onClick={() => {
          toggleList(editor, {
            listStyleType: ListStyleType.Disc,
          });
        }}
        data-state={pressed ? 'on' : 'off'}
      >
        <List className="size-4" />
      </ToolbarSplitButtonPrimary>

      <DropdownMenu open={open} onOpenChange={setOpen} modal={false}>
        <DropdownMenuTrigger asChild>
          <ToolbarSplitButtonSecondary
            aria-label={`${t('plateJs.toolbar.bulletedList')}: ${t('plateJs.toolbar.more')}`}
          />
        </DropdownMenuTrigger>

        <DropdownMenuContent align="start" alignOffset={-32}>
          <DropdownMenuGroup>
            <DropdownMenuItem
              onClick={() =>
                toggleList(editor, {
                  listStyleType: ListStyleType.Disc,
                })
              }
            >
              <div className="flex items-center gap-2">
                <div className="size-2 rounded-full border border-current bg-current" />
                {t('plateJs.toolbar.listTypes.bulleted.default')}
              </div>
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() =>
                toggleList(editor, {
                  listStyleType: ListStyleType.Circle,
                })
              }
            >
              <div className="flex items-center gap-2">
                <div className="size-2 rounded-full border border-current" />
                {t('plateJs.toolbar.listTypes.bulleted.circle')}
              </div>
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() =>
                toggleList(editor, {
                  listStyleType: ListStyleType.Square,
                })
              }
            >
              <div className="flex items-center gap-2">
                <div className="size-2 border border-current bg-current" />
                {t('plateJs.toolbar.listTypes.bulleted.square')}
              </div>
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </ToolbarSplitButton>
  );
}

export function NumberedListToolbarButton({ compact = false }: { compact?: boolean } = {}) {
  const editor = useEditorRef();
  const [open, setOpen] = React.useState(false);
  const { t } = useTranslation();

  const pressed = useEditorSelector(
    editor =>
      someList(editor, [
        ListStyleType.Decimal,
        ListStyleType.LowerAlpha,
        ListStyleType.UpperAlpha,
        ListStyleType.LowerRoman,
        ListStyleType.UpperRoman,
      ]),
    []
  );

  if (compact) {
    return (
      <ToolbarButton
        data-action-id="forms.compact-rich-text.toggle.numbered-list"
        tooltip={t('plateJs.toolbar.numberedList')}
        pressed={pressed}
        onClick={() => toggleList(editor, { listStyleType: ListStyleType.Decimal })}
      >
        <ListOrdered className="size-4" />
      </ToolbarButton>
    );
  }

  return (
    <ToolbarSplitButton pressed={open}>
      <ToolbarSplitButtonPrimary
        aria-label={t('plateJs.toolbar.numberedList')}
        className="data-[state=on]:bg-success data-[state=on]:text-success-foreground"
        onClick={() =>
          toggleList(editor, {
            listStyleType: ListStyleType.Decimal,
          })
        }
        data-state={pressed ? 'on' : 'off'}
      >
        <ListOrdered className="size-4" />
      </ToolbarSplitButtonPrimary>

      <DropdownMenu open={open} onOpenChange={setOpen} modal={false}>
        <DropdownMenuTrigger asChild>
          <ToolbarSplitButtonSecondary
            aria-label={`${t('plateJs.toolbar.numberedList')}: ${t('plateJs.toolbar.more')}`}
          />
        </DropdownMenuTrigger>

        <DropdownMenuContent align="start" alignOffset={-32}>
          <DropdownMenuGroup>
            <DropdownMenuItem
              onSelect={() =>
                toggleList(editor, {
                  listStyleType: ListStyleType.Decimal,
                })
              }
            >
              {t('plateJs.toolbar.listTypes.decimal')}
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() =>
                toggleList(editor, {
                  listStyleType: ListStyleType.LowerAlpha,
                })
              }
            >
              {t('plateJs.toolbar.listTypes.lowerAlpha')}
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() =>
                toggleList(editor, {
                  listStyleType: ListStyleType.UpperAlpha,
                })
              }
            >
              {t('plateJs.toolbar.listTypes.upperAlpha')}
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() =>
                toggleList(editor, {
                  listStyleType: ListStyleType.LowerRoman,
                })
              }
            >
              {t('plateJs.toolbar.listTypes.lowerRoman')}
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() =>
                toggleList(editor, {
                  listStyleType: ListStyleType.UpperRoman,
                })
              }
            >
              {t('plateJs.toolbar.listTypes.upperRoman')}
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </ToolbarSplitButton>
  );
}

export function TodoListToolbarButton(props: React.ComponentProps<typeof ToolbarButton>) {
  const state = useIndentTodoToolBarButtonState({ nodeType: 'todo' });
  const { props: buttonProps } = useIndentTodoToolBarButton(state);
  const { t } = useTranslation();

  return (
    <ToolbarButton {...props} {...buttonProps} tooltip={t('plateJs.toolbar.todoList')}>
      <ListTodoIcon />
    </ToolbarButton>
  );
}
