import { useMemo } from 'react';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { TypeaheadCombobox } from '@/features/shared/ui/typeahead';
import { useCohostGroupOptions } from '@/zero/events/useEventCohostState';

interface EventCohostGroupPickerProps {
  primaryGroupId: string;
  excludedGroupIds?: readonly string[];
  disabled?: boolean;
  values: readonly string[];
  onValuesChange: (ids: string[]) => void;
}

export function EventCohostGroupPicker({
  primaryGroupId,
  excludedGroupIds,
  disabled,
  values,
  onValuesChange,
}: EventCohostGroupPickerProps) {
  const { t } = useTranslation();
  const { primaryGroup, groups, isLoading } = useCohostGroupOptions(primaryGroupId);
  const availableItems = useMemo(
    () =>
      (groups ?? [])
        .filter(
          group =>
            group.id !== primaryGroupId &&
            !excludedGroupIds?.includes(group.id) &&
            (group.tutorial_run_id ?? null) === (primaryGroup?.tutorial_run_id ?? null)
        )
        .map(group => ({
          id: group.id,
          label: group.name || group.id,
          avatar: group.image_url,
          entityType: 'group' as const,
        })),
    [groups, primaryGroupId, primaryGroup?.tutorial_run_id, excludedGroupIds]
  );

  const missingItems = values
    .filter(id => !availableItems.some(item => item.id === id))
    .map(id => ({
      id,
      label: t('features.events.cohosts.unavailableGroup'),
      entityType: 'group' as const,
    }));

  const label = t('features.events.cohosts.selectGroups');
  return (
    <TypeaheadCombobox
      multiple
      values={values}
      onValuesChange={onValuesChange}
      items={missingItems.length ? [...availableItems, ...missingItems] : availableItems}
      entityTypes={['group']}
      label={label}
      inputAttributes={{ 'aria-label': label }}
      placeholder={t('features.events.cohosts.searchGroups')}
      filterFn={item => !missingItems.some(group => group.id === item.id)}
      disabled={disabled || isLoading}
      disablePortal
    />
  );
}
