import { useEffect, useMemo, useRef, useState } from 'react';
import { translate as translateText } from '@/features/shared/hooks/use-translation';
import { toast } from '@/features/shared/ui/ui/sonner';

import {
  serializePqlFilter,
  type PqlFieldDefinition,
  type PqlFilter,
} from '../logic/applyPqlFilter';
import { buildPqlCodeFilter, parsePqlExpression } from '../logic/pqlQueryLanguage';

function formatPlaceholderValue(value: string): string {
  return /^[A-Za-z0-9_.:-]+$/.test(value) ? value : JSON.stringify(value);
}

function buildQueryPlaceholder<TItem, TFieldKey extends string>(
  fields: readonly PqlFieldDefinition<TItem, TFieldKey>[]
): string {
  const firstField = fields[0];
  if (!firstField) {
    return 'field == value AND (other_field IN (value1, value2) OR third_field IS SET)';
  }

  const firstOperator = firstField.operators.includes('contains') ? 'CONTAINS' : '==';
  const firstValue = firstField.options?.[0]?.label ?? 'value';
  const firstClause = `${firstField.key} ${firstOperator} ${formatPlaceholderValue(firstValue)}`;

  const inField = fields.find(
    field => field.key !== firstField.key && field.operators.includes('in')
  );
  if (inField?.options && inField.options.length > 0) {
    const inValues = inField.options
      .slice(0, 2)
      .map(option => formatPlaceholderValue(option.label))
      .join(', ');

    return `${firstClause} AND (${inField.key} IN (${inValues}))`;
  }

  const isSetField = fields.find(
    field => field.key !== firstField.key && field.operators.includes('is_set')
  );
  if (isSetField) {
    return `${firstClause} AND ${isSetField.key} IS SET`;
  }

  return firstClause;
}

interface UsePqlFilterBuilderDialogControllerOptions<TItem, TFieldKey extends string> {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fields: readonly PqlFieldDefinition<TItem, TFieldKey>[];
  filter?: PqlFilter<TFieldKey> | null;
  onSave: (filter: PqlFilter<TFieldKey>) => void | Promise<void>;
}

export function usePqlFilterBuilderDialogController<TItem, TFieldKey extends string>({
  open,
  onOpenChange,
  fields,
  filter,
  onSave,
}: UsePqlFilterBuilderDialogControllerOptions<TItem, TFieldKey>) {
  const [label, setLabel] = useState('');
  const [query, setQuery] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const pendingSave = useRef<{ dismissed: boolean } | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }

    setSaveFailed(false);
    if (filter) {
      setLabel(filter.label);
      setQuery(serializePqlFilter(filter));
      return;
    }

    setLabel('');
    setQuery('');
  }, [filter, open]);

  const parseResult = useMemo(
    () =>
      query.trim().length === 0
        ? { expression: null, issues: [] as const }
        : parsePqlExpression(query, fields),
    [fields, query]
  );

  const queryPlaceholder = useMemo(() => buildQueryPlaceholder(fields), [fields]);

  const isLabelValid = label.trim().length > 0;
  const isQueryValid =
    query.trim().length > 0 && Boolean(parseResult.expression) && parseResult.issues.length === 0;

  const isValid = isLabelValid && isQueryValid;

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && pendingSave.current) {
      pendingSave.current.dismissed = true;
    }
    onOpenChange(nextOpen);
  };

  const handleSave = async () => {
    if (!isValid || pendingSave.current) {
      return;
    }

    const nextFilter = buildPqlCodeFilter({
      id: filter?.id,
      label,
      query,
      fields,
    });

    if (!nextFilter.filter) return;

    const attempt = { dismissed: false };
    pendingSave.current = attempt;
    setIsSaving(true);
    setSaveFailed(false);
    try {
      const save = onSave(nextFilter.filter);
      if (save) await save;
    } catch {
      if (attempt.dismissed) {
        toast.error(translateText('common.workspace.saveFailed'));
      } else {
        setSaveFailed(true);
      }
      return;
    } finally {
      pendingSave.current = null;
      setIsSaving(false);
    }

    if (!attempt.dismissed) onOpenChange(false);
  };

  return {
    isLabelValid,
    isQueryValid,
    isSaving,
    isValid,
    issues: parseResult.issues,
    label,
    onLabelChange: setLabel,
    onOpenChange: handleOpenChange,
    onQueryChange: setQuery,
    onSave: handleSave,
    query,
    queryPlaceholder,
    saveFailed,
  };
}
