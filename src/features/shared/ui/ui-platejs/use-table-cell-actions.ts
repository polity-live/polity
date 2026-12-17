import { getTableGridAbove } from '@platejs/table';
import { TablePlugin, useTableMergeState } from '@platejs/table/react';
import { useEditorSelector, useReadOnly } from 'platejs/react';

export function useTableCellActions() {
  const { canMerge } = useTableMergeState();
  const readOnly = useReadOnly();
  const canSplit = useEditorSelector(
    editor => {
      if (readOnly || editor.getOptions(TablePlugin).disableMerge || !editor.api.isCollapsed()) {
        return false;
      }

      // The merge selection API omits single cells, including merged cells under the caret.
      const entry = getTableGridAbove(editor, { format: 'cell' })[0];
      if (!entry) return false;

      const { table } = editor.getApi(TablePlugin);
      const [cell] = entry;
      return table.getColSpan(cell) > 1 || table.getRowSpan(cell) > 1;
    },
    [readOnly]
  );

  return { canMerge, canSplit };
}
