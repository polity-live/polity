import { useTranslation } from '@/features/shared/hooks/use-translation';
import type { DecisionItem } from './types';

export function DecisionResultsNotice({
  state,
}: {
  state: NonNullable<DecisionItem['resultsState']>;
}) {
  const { t } = useTranslation();
  const loading = state === 'loading';

  return (
    <p className="text-muted-foreground text-xs" role={loading ? 'status' : undefined}>
      {loading
        ? t('features.decisionTerminal.status.resultsLoading')
        : t('features.decisionTerminal.status.resultsUnavailable')}
    </p>
  );
}
