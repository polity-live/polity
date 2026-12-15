import { richTextToFormValue } from '@/features/shared/logic/richText';
import { buildRecurringEventFields } from '@/features/events/logic/buildRecurringEventFields';
import { parseRRuleToFormState } from '@/features/events/logic/rruleHelpers';
import type { GroupRole, RoleEditorFormState } from '../types/group.types';
import { formatLocalDateInput, toLocalTimestamp } from '@/features/shared/logic/localDateTime';
import { translate } from '@/features/shared/hooks/use-translation';

interface RoleEditorMutationOptions {
  allowGuestRequestDefault?: boolean;
  allowGuestInviteDefault?: boolean;
  includeRecurringFields?: boolean;
}

export function emptyRoleEditorForm(): RoleEditorFormState {
  return {
    name: '',
    description: '',
    assignee_kind: 'member',
    assignment_mode: 'assigned',
    visibility: 'public',
    term_pattern: 'none',
    term_interval: 1,
    term_start_date: '',
    scheduled_revote_date: '',
    default_request_role: false,
    default_invite_role: false,
  };
}

export function roleToEditorForm(role: GroupRole): RoleEditorFormState {
  const recurrence = role.recurrence_rule ? parseRRuleToFormState(role.recurrence_rule) : null;

  return {
    name: role.name ?? '',
    description: richTextToFormValue(role.description),
    assignee_kind: role.assignee_kind === 'guest' ? 'guest' : 'member',
    assignment_mode: role.assignment_mode === 'elected' ? 'elected' : 'assigned',
    visibility:
      role.visibility === 'authenticated' || role.visibility === 'private'
        ? role.visibility
        : 'public',
    term_pattern:
      recurrence?.pattern === 'four-yearly' || recurrence?.pattern === 'yearly'
        ? recurrence.pattern
        : role.is_recurring
          ? 'yearly'
          : 'none',
    term_interval: recurrence?.interval ?? role.recurrence_interval ?? 1,
    term_start_date: toDateInput(role.term_start_date),
    scheduled_revote_date: toDateInput(role.scheduled_revote_date),
    default_request_role: Boolean(role.default_request_role),
    default_invite_role: Boolean(role.default_invite_role),
  };
}

export function roleEditorFormToMutation(form: RoleEditorFormState) {
  return roleEditorFormToMutationWithOptions(form);
}

export function roleEditorFormToMutationWithOptions(
  form: RoleEditorFormState,
  options: RoleEditorMutationOptions = {}
) {
  const {
    allowGuestRequestDefault = false,
    allowGuestInviteDefault = false,
    includeRecurringFields = true,
  } = options;
  const recurrence =
    form.term_pattern === 'none'
      ? null
      : {
          pattern: form.term_pattern,
          interval: Math.max(1, form.term_interval || 1),
          weekdays: [],
          endDate: null,
        };

  return {
    name: form.name.trim(),
    description: form.description.trim() || null,
    assignee_kind: form.assignee_kind,
    assignment_mode: form.assignment_mode,
    visibility: form.visibility,
    term_start_date: includeRecurringFields ? toTimestamp(form.term_start_date) : null,
    scheduled_revote_date: includeRecurringFields ? toTimestamp(form.scheduled_revote_date) : null,
    default_request_role:
      form.assignee_kind === 'guest' && !allowGuestRequestDefault
        ? false
        : form.assignee_kind === 'member' && allowGuestRequestDefault
          ? false
          : form.default_request_role,
    default_invite_role:
      form.assignee_kind === 'guest' && !allowGuestInviteDefault
        ? false
        : form.assignee_kind === 'member' && allowGuestInviteDefault
          ? false
          : form.default_invite_role,
    ...buildRecurringEventFields({
      isRecurring: includeRecurringFields && form.term_pattern !== 'none',
      recurrence,
    }),
  };
}

export function formatRoleTermLabel(
  role: Pick<
    GroupRole,
    'is_recurring' | 'recurrence_rule' | 'recurrence_interval' | 'scheduled_revote_date'
  >,
  dateFormatter?: Intl.DateTimeFormat
) {
  if (!role.is_recurring) {
    return role.scheduled_revote_date
      ? translate('features.groups.roleTerms.revote', {
          date: dateFormatter
            ? dateFormatter.format(role.scheduled_revote_date)
            : toDateInput(role.scheduled_revote_date),
        })
      : translate('features.groups.roleTerms.open');
  }

  if (role.recurrence_rule) {
    try {
      const recurrence = parseRRuleToFormState(role.recurrence_rule);
      if (recurrence.pattern === 'four-yearly') {
        return translate('features.groups.roleTerms.everyYears', {
          count: recurrence.interval * 4,
        });
      }
      if (recurrence.pattern === 'yearly') {
        return translate('features.groups.roleTerms.everyYears', {
          count: recurrence.interval,
        });
      }
    } catch {
      return role.recurrence_rule;
    }
  }

  return role.recurrence_interval && role.recurrence_interval > 1
    ? translate('features.groups.roleTerms.everyYears', {
        count: role.recurrence_interval,
      })
    : translate('features.groups.roleTerms.recurring');
}

export function toDateInput(value: number | null | undefined) {
  return formatLocalDateInput(value);
}

function toTimestamp(value: string) {
  return toLocalTimestamp(value);
}
