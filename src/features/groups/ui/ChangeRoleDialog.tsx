import { useLanguageStore } from '@/features/shared/global-state/language.store';
import { localizeRoleCopy, type RoleCopyScope } from '@/features/roles/logic/localizeRoleCopy';
/**
 * Change Role Dialog Component
 *
 * Allows promoting or demoting a member by selecting a new role.
 * Roles are split into promotion and demotion sections based on sort_order.
 */

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { type ColumnDef } from '@/features/shared/ui/data-table';
import { RoleBadge, StatusBadge } from '@/features/shared/ui/status';
import {
  buildRightsSummaryForRoles,
  sortGroupRoles,
  type MembershipRightSummary,
} from '../logic/buildMembershipRightsSummary';
import type { ParticipationRoleLike } from '@/features/shared/types/participation';
import { translate as translateText } from '@/features/shared/hooks/use-translation';
import {
  AMENDMENT_ACTION_RIGHTS,
  BLOG_ACTION_RIGHTS,
  EVENT_ACTION_RIGHTS,
  GROUP_ACTION_RIGHTS,
} from '@/zero/rbac/constants';

interface ChangeRoleDialogProps<TRole extends ParticipationRoleLike> {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  memberName: string;
  currentRoles: TRole[];
  initialRoleId?: string;
  memberSelection?: { picker: ReactNode; selectedMemberId?: string };
  roleScope?: RoleCopyScope;
  roles: TRole[];
  onConfirm: (newRoleIds: string[]) => void;
  title?: string;
  emptyRolesLabel?: string;
  noSelectedRolesLabel?: string;
  emptyRightsLabel?: string;
  cancelLabel?: string;
  submitLabel?: string;
}
import { ChangeRoleDialogView } from './ChangeRoleDialogView';
export function ChangeRoleDialog<TRole extends ParticipationRoleLike>({
  isOpen,
  onOpenChange,
  memberName,
  currentRoles,
  initialRoleId,
  memberSelection,
  roles,
  roleScope = 'group',
  onConfirm,
  title = translateText('generated.inline.0077_manage_roles_5f9b8531'),
  emptyRolesLabel = translateText('generated.inline.0078_no_roles_available_ba017ee7'),
  noSelectedRolesLabel = translateText('generated.inline.0079_no_roles_selected_3f84503b'),
  emptyRightsLabel = translateText(
    'generated.inline.0080_no_explicit_action_rights_are_assigned_throug_a897bc09'
  ),
  cancelLabel = translateText('common.actions.cancel'),
  submitLabel = translateText('generated.inline.0081_save_roles_61bdd2b8'),
}: ChangeRoleDialogProps<TRole>) {
  const language = useLanguageStore(state => state.language);
  const displayRole = (role: TRole) => localizeRoleCopy(roleScope, role, language);
  const [roleEdits, setRoleEdits] = useState(() => new Map<string, boolean>());
  const [rightsOpen, setRightsOpen] = useState(true);
  const selectedMemberId = memberSelection?.selectedMemberId;
  const memberReady = !memberSelection || Boolean(selectedMemberId);
  const availableInitialRoleId = roles.some(role => role.id === initialRoleId)
    ? initialRoleId
    : undefined;
  const canConfirm = memberReady && (!initialRoleId || Boolean(availableInitialRoleId));

  useEffect(() => {
    setRoleEdits(new Map());
    setRightsOpen(true);
  }, [initialRoleId, isOpen, selectedMemberId]);

  const sortedRoles = useMemo(() => sortGroupRoles(roles), [roles]);
  const baseRoleIds = useMemo(() => {
    const ids = new Set(currentRoles.map(role => role.id).filter(Boolean));
    if (availableInitialRoleId) ids.add(availableInitialRoleId);
    return ids;
  }, [availableInitialRoleId, currentRoles]);

  const selectedRoleIds = useMemo(() => {
    if (!isOpen || !memberReady) return [];
    const ids = new Set(baseRoleIds);
    for (const [id, checked] of roleEdits) {
      if (!checked) ids.delete(id);
      if (checked && roles.some(role => role.id === id)) ids.add(id);
    }
    return [...ids];
  }, [baseRoleIds, isOpen, memberReady, roleEdits, roles]);

  const selectedRoles = useMemo(
    () => sortedRoles.filter(role => selectedRoleIds.includes(role.id)),
    [selectedRoleIds, sortedRoles]
  );

  const actionRights = {
    amendment: AMENDMENT_ACTION_RIGHTS,
    blog: BLOG_ACTION_RIGHTS,
    event: EVENT_ACTION_RIGHTS,
    group: GROUP_ACTION_RIGHTS,
  }[roleScope];
  const rightsSummary = useMemo(
    () => buildRightsSummaryForRoles(selectedRoles, actionRights),
    [actionRights, selectedRoles, language]
  );

  const currentRoleNames = currentRoles
    .map(role => displayRole(role).name)
    .filter(Boolean)
    .join(', ');
  const selectedRoleNames = selectedRoles
    .map(
      role => displayRole(role).name || translateText('components.membershipTables.roleFallback')
    )
    .join(', ');
  const rightsColumns: ColumnDef<MembershipRightSummary>[] = [
    {
      id: 'right',
      header: translateText('generated.inline.0669_effective_right_706cda84'),
      meta: {
        className: 'min-w-[220px]',
      },
      cell: ({ row }) => (
        <div className="space-y-1">
          <div className="font-medium">{row.original.label}</div>
          <div className="text-muted-foreground text-xs">
            {row.original.resource} / {row.original.action}
          </div>
        </div>
      ),
    },
    {
      id: 'grantedBy',
      header: translateText('generated.inline.0670_granted_by_9db3801b'),
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-2">
          {row.original.sources.map(source => (
            <div
              key={`${row.original.key}-${source.roleId}`}
              className="border-border/70 bg-muted/30 rounded-md border px-3 py-2 text-xs"
            >
              <RoleBadge>
                {
                  localizeRoleCopy(
                    roleScope,
                    selectedRoles.find(role => role.id === source.roleId) ?? {
                      name: source.roleName,
                    },
                    language
                  ).name
                }
              </RoleBadge>
              {!source.isDirect ? (
                <span className="text-muted-foreground ml-2">
                  {translateText('generated.inline.0082_via_a19e070e')}
                  {source.viaLabel}
                </span>
              ) : null}
              <StatusBadge
                status={source.isDirect ? 'direct' : 'implied'}
                tone={source.isDirect ? 'success' : 'info'}
                className="ml-2"
              >
                {source.isDirect
                  ? translateText('generated.inline.0083_direct_24a1733c')
                  : translateText('generated.inline.0084_implied_b0cc834f')}
              </StatusBadge>
            </div>
          ))}
        </div>
      ),
    },
  ];

  const handleConfirm = () => {
    if (!canConfirm) return;
    onConfirm(selectedRoleIds);
    handleOpenChange(false);
  };

  const handleOpenChange = (open: boolean) => {
    if (!open) {
      setRoleEdits(new Map());
      setRightsOpen(true);
    }
    onOpenChange(open);
  };

  const toggleRoleSelection = (roleId: string, checked: boolean) => {
    setRoleEdits(previous => {
      const edits = new Map(previous);
      if (checked === baseRoleIds.has(roleId)) {
        edits.delete(roleId);
      } else {
        edits.set(roleId, checked);
      }
      return edits;
    });
  };
  return (
    <ChangeRoleDialogView
      roleScope={roleScope}
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      memberName={memberName}
      memberPicker={memberSelection?.picker}
      memberReady={memberReady}
      canConfirm={canConfirm}
      currentRoles={currentRoles}
      roles={roles}
      onConfirm={onConfirm}
      title={title}
      emptyRolesLabel={emptyRolesLabel}
      noSelectedRolesLabel={noSelectedRolesLabel}
      emptyRightsLabel={emptyRightsLabel}
      cancelLabel={cancelLabel}
      submitLabel={submitLabel}
      selectedRoleIds={selectedRoleIds}
      rightsOpen={rightsOpen}
      setRightsOpen={setRightsOpen}
      sortedRoles={sortedRoles}
      selectedRoles={selectedRoles}
      rightsSummary={rightsSummary}
      currentRoleNames={currentRoleNames}
      selectedRoleNames={selectedRoleNames}
      rightsColumns={rightsColumns}
      handleConfirm={handleConfirm}
      handleOpenChange={handleOpenChange}
      toggleRoleSelection={toggleRoleSelection}
    />
  );
}
