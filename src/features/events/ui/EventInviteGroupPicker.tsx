import { useMemo } from 'react';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { TypeaheadCombobox } from '@/features/shared/ui/typeahead';
import { useGroupsWithMembershipManagement } from '@/zero/groups/useGroupState';

export interface EventInviteGroup {
  id: string;
  name: string;
}

interface EventInviteGroupPickerProps {
  values: readonly EventInviteGroup[];
  onValuesChange: (groups: EventInviteGroup[]) => void;
  disabled?: boolean;
}

export function EventInviteGroupPicker({
  values,
  onValuesChange,
  disabled,
}: EventInviteGroupPickerProps) {
  const { t } = useTranslation();
  const label = t('features.events.participants.groupInvitation.group');
  const { groups, isLoading } = useGroupsWithMembershipManagement();
  const { items, itemsById, unavailableIds } = useMemo(() => {
    const itemsById = new Map(
      (groups ?? []).map(group => [
        group.id,
        {
          id: group.id,
          entityType: 'group' as const,
          label: group.name?.trim() || group.id,
          avatar: group.image_url ?? null,
        },
      ])
    );
    const unavailableIds = new Set<string>();
    for (const group of values) {
      if (itemsById.has(group.id)) continue;
      unavailableIds.add(group.id);
      itemsById.set(group.id, {
        id: group.id,
        entityType: 'group',
        label: group.name,
        avatar: null,
      });
    }

    return { items: [...itemsById.values()], itemsById, unavailableIds };
  }, [groups, values]);

  return (
    <TypeaheadCombobox
      items={items}
      entityTypes={['group']}
      label={label}
      inputAttributes={{ 'aria-label': label }}
      filterFn={item => !unavailableIds.has(item.id)}
      placeholder={t('features.events.participants.groupInvitation.placeholder')}
      multiple
      values={values.map(group => group.id)}
      onValuesChange={ids =>
        onValuesChange(
          ids.flatMap(id => {
            const item = itemsById.get(id);
            return item ? [{ id, name: item.label }] : [];
          })
        )
      }
      showAllOnFocus
      disablePortal
      disabled={disabled || isLoading}
    />
  );
}
