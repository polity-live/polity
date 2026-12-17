import * as React from 'react';

import type { DropdownMenuProps } from '@radix-ui/react-dropdown-menu';

import { TablePlugin } from '@platejs/table/react';
import { KEYS } from 'platejs';
import { useEditorPlugin } from 'platejs/react';
import { useTranslation } from 'react-i18next';
import { TableToolbarButtonView } from './TableToolbarButtonView';
import { useTableCellActions } from './use-table-cell-actions';
export function TableToolbarButton(props: DropdownMenuProps) {
  const { editor, tf } = useEditorPlugin(TablePlugin);
  const { t } = useTranslation();
  const [open, setOpen] = React.useState(false);
  // Opening the menu can precede Plate's selection notification after loading a document.
  const tableSelected = editor.api.some({ match: { type: KEYS.table } });
  const mergeState = useTableCellActions();
  return (
    <TableToolbarButtonView
      props={props}
      tableSelected={tableSelected}
      editor={editor}
      tf={tf}
      t={t}
      open={open}
      setOpen={setOpen}
      mergeState={mergeState}
    />
  );
}
