import type { ReactNode } from 'react';
import { List, ListFilter } from 'lucide-react';
import { Button } from '../ui/button';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import type { CollectionView } from '@/zero/preferences/workspace-schema';

export function CollectionViewToggle({
  value,
  onChange,
  children,
  actionIds,
}: {
  value: CollectionView | null;
  onChange: (view: CollectionView) => void;
  children?: ReactNode;
  actionIds?: Partial<Record<CollectionView, string>>;
}) {
  const { t } = useTranslation();
  return (
    <div
      data-slot="collection-toggle"
      role="group"
      aria-label={t('common.workspace.collectionView')}
      className="inline-flex shrink-0 gap-1 rounded-2xl bg-[var(--ui-field)] p-1"
    >
      {(['cards', 'compact'] as const).map(view => {
        const Icon = view === 'cards' ? List : ListFilter;
        const label = t(
          view === 'cards' ? 'common.workspace.cardsView' : 'common.workspace.compactView'
        );
        return (
          <Button
            key={view}
            type="button"
            variant={value === view ? 'secondary' : 'ghost'}
            size="icon"
            className="aria-pressed:bg-background rounded-xl border-0 aria-pressed:shadow-sm"
            aria-label={label}
            title={label}
            aria-pressed={value === view}
            onClick={() => onChange(view)}
            data-action-id={actionIds?.[view] ?? 'collection.view.select'}
          >
            <Icon className="size-4" />
          </Button>
        );
      })}
      {children}
    </div>
  );
}
