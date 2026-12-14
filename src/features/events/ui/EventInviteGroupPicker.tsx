import { useMemo } from 'react';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { TypeaheadCombobox } from '@/features/shared/ui/typeahead';
import { useGroupsWithMembershipManagement } from '@/zero/groups/useGroupState';

export interface EventInviteGroup {
  id: string;
  name: string;
}

interface EventInviteGroupPickerProps {
  value: EventInviteGroup | null;
  onChange: (group: EventInviteGroup | null) => void;
  disabled?: boolean;
}

export function EventInviteGroupPicker({ value, onChange, disabled }: EventInviteGroupPickerProps) {
  const { t } = useTranslation();
  const label = t('features.events.participants.groupInvitation.group');
  const { groups, isLoading } = useGroupsWithMembershipManagement();
  const { items, unavailableGroupId } = useMemo(() => {
    const available = (groups ?? []).map(group => ({
      id: group.id,
      entityType: 'group' as const,
      label: group.name?.trim() || group.id,
      avatar: group.image_url,
    }));
    if (!value || available.some(group => group.id === value.id)) {
      return { items: available, unavailableGroupId: undefined };
    }

    // Keep an unavailable draft selection removable without offering it as a search result.
    return {
      items: [
        ...available,
        { id: value.id, entityType: 'group' as const, label: value.name, avatar: null },
      ],
      unavailableGroupId: value.id,
    };
  }, [groups, value]);

  return (
    <TypeaheadCombobox
      items={items}
      entityTypes={['group']}
      label={label}
      inputAttributes={{ 'aria-label': label }}
      filterFn={item => item.id !== unavailableGroupId}
      placeholder={t('features.events.participants.groupInvitation.placeholder')}
      value={value?.id}
      onChange={item => onChange(item ? { id: item.id, name: item.label } : null)}
      showAllOnFocus
      disablePortal
      disabled={disabled || isLoading}
    />
  );
}
