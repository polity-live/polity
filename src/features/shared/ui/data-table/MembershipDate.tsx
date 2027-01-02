import { useLanguageStore } from '@/features/shared/global-state/language.store';
import { DateCell } from '@/features/shared/ui/data-table/DataTableParts';

export function MembershipDate({
  value,
  emptyLabel,
}: {
  value?: number | string | Date | null;
  emptyLabel: string;
}) {
  const language = useLanguageStore(state => state.language);
  return (
    <span className="text-muted-foreground whitespace-nowrap">
      <DateCell value={value} locale={language} emptyLabel={emptyLabel} />
    </span>
  );
}
