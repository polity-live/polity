import { useTranslation } from '@/features/shared/hooks/use-translation';
import { TypeaheadField } from '@/features/shared/ui/form/TypeaheadField';
import { TODO_LINK_KINDS } from '../logic/todoLinks';
import type { TodoLinks, TodoLinkSource } from '../types/todo.types';

export function TodoLinkEditor({
  current,
  links,
  onChange,
}: {
  current?: TodoLinkSource;
  links?: TodoLinks;
  onChange: (links: TodoLinks) => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="space-y-4">
      {TODO_LINK_KINDS.map(kind => {
        const draft = links?.[kind];
        const savedTarget = current?.[kind];
        const savedId = current?.[`${kind}_id`];
        const target = draft === undefined ? savedTarget : draft;
        const value = draft === undefined ? (savedId ?? undefined) : draft?.id;
        const selectedItem = value
          ? {
              id: value,
              entityType: kind,
              label: target
                ? target.title || t(`features.todos.links.${kind}`)
                : t('features.todos.links.hidden'),
              url: target ? `/${kind}/${target.id}` : undefined,
            }
          : undefined;

        return (
          <TypeaheadField
            key={kind}
            label={t(`features.todos.links.fieldLabel.${kind}`)}
            entityTypes={[kind]}
            value={value}
            selectedItem={selectedItem}
            placeholder={t(`features.todos.links.search.${kind}`)}
            filterFn={savedId && !savedTarget ? item => item.id !== savedId : undefined}
            onChange={item =>
              onChange({ ...links, [kind]: item ? { id: item.id, title: item.label } : null })
            }
          />
        );
      })}
    </div>
  );
}
