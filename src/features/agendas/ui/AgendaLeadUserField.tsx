import { useUserSearchInputController } from '@/features/create/hooks/useUserSearchInputController';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import type { TypeaheadItem } from '@/features/shared/logic/typeaheadHelpers';
import { CreateTypeaheadField } from '@/features/shared/ui/form';
import { getAgendaLeadRoleKey } from '../logic/agendaUiHelpers';

const NO_EXCLUDED_USERS: readonly string[] = [];

interface AgendaLeadUserFieldProps {
  agendaItemType?: string | null;
  value: string | null;
  onChange: (userId: string | null) => void;
  disablePortal?: boolean;
  disabled?: boolean;
}

export function AgendaLeadUserField({
  agendaItemType,
  value,
  onChange,
  disablePortal,
  disabled,
}: AgendaLeadUserFieldProps) {
  const { t } = useTranslation();
  const label = t(getAgendaLeadRoleKey(agendaItemType));
  const { items } = useUserSearchInputController({ excludeUserIds: NO_EXCLUDED_USERS });
  const unavailableItem: TypeaheadItem | undefined =
    value && !items.some(item => item.id === value)
      ? { id: value, entityType: 'user', label: t('features.events.agenda.leadProfileUnavailable') }
      : undefined;

  return (
    <CreateTypeaheadField
      label={label}
      inputAttributes={{ 'aria-label': label }}
      placeholder={t('generated.inline.0044_search_users_by_name_or_handle_00f8d0a6')}
      items={unavailableItem ? [...items, unavailableItem] : items}
      filterFn={item => item.id !== unavailableItem?.id}
      value={value ?? undefined}
      onChange={item => onChange(item?.id ?? null)}
      disablePortal={disablePortal}
      disabled={disabled}
    />
  );
}
