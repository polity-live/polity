import { useLanguageStore } from '@/features/shared/global-state/language.store';
import { useRef, type ReactNode } from 'react';
import { localizeRoleCopy, type RoleCopyScope } from '@/features/roles/logic/localizeRoleCopy';
import { featureThemeClassName } from '@/features/shared/theme';
import { FormControlLabel, FormControlCheckbox } from '@/features/shared/ui/form';
/**
 * Change Role Dialog Component
 *
 * Allows promoting or demoting a member by selecting a new role.
 * Roles are split into promotion and demotion sections based on sort_order.
 */

import { Dialog, DialogDescription, DialogTitle } from '@/features/shared/ui/ui/dialog';
import {
  ManagementDialogBody,
  ManagementDialogContent,
  ManagementDialogFooter,
  ManagementDialogHeader,
} from '@/features/shared/ui/dialog/ManagementDialog';
import { DataTable } from '@/features/shared/ui/data-table';
import { StatusBadge } from '@/features/shared/ui/status';
import { Button } from '@/features/shared/ui/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/features/shared/ui/ui/collapsible';
import { ChevronDown, ShieldCheck } from 'lucide-react';
import { translate as translateText } from '@/features/shared/hooks/use-translation';
import { RoleTag } from './RoleTag';
export interface ChangeRoleDialogViewProps {
  isOpen: any;
  onOpenChange: any;
  memberName: any;
  memberPicker?: ReactNode;
  memberReady?: boolean;
  canConfirm?: boolean;
  currentRoles: any;
  roleScope?: RoleCopyScope;
  roles: any;
  onConfirm: any;
  title: any;
  emptyRolesLabel: any;
  noSelectedRolesLabel: any;
  emptyRightsLabel: any;
  cancelLabel: any;
  submitLabel: any;
  selectedRoleIds: any;
  setSelectedRoleIds: any;
  rightsOpen: any;
  setRightsOpen: any;
  sortedRoles: any;
  selectedRoles: any;
  rightsSummary: any;
  currentRoleNames: any;
  selectedRoleNames: any;
  rightsColumns: any;
  handleConfirm: any;
  handleOpenChange: any;
  toggleRoleSelection: any;
}

export function ChangeRoleDialogView({
  isOpen,
  memberName,
  memberPicker,
  memberReady = true,
  canConfirm = true,
  title,
  emptyRolesLabel,
  noSelectedRolesLabel,
  emptyRightsLabel,
  cancelLabel,
  submitLabel,
  selectedRoleIds,
  rightsOpen,
  setRightsOpen,
  roleScope = 'group',
  sortedRoles,
  selectedRoles,
  rightsSummary,
  currentRoleNames,
  selectedRoleNames,
  rightsColumns,
  handleConfirm,
  handleOpenChange,
  toggleRoleSelection,
}: ChangeRoleDialogViewProps) {
  const language = useLanguageStore(state => state.language);
  const titleRef = useRef<HTMLHeadingElement>(null);
  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <ManagementDialogContent
        className="sm:max-w-[920px]"
        onOpenAutoFocus={event => {
          if (!memberPicker || !titleRef.current) return;
          event.preventDefault();
          titleRef.current.focus({ preventScroll: true });
        }}
      >
        <ManagementDialogHeader>
          <DialogTitle ref={titleRef} tabIndex={memberPicker ? -1 : undefined}>
            {title}
          </DialogTitle>
          <DialogDescription>
            {memberReady ? (
              <>
                {translateText('features.groups.roleDetails.assignRolesTo')}{' '}
                <span className="font-medium">{memberName}</span>.
                {currentRoleNames && (
                  <>
                    {' '}
                    {translateText('generated.inline.0664_current_roles_48ba4d9c')}{' '}
                    <span className="font-medium">{currentRoleNames}</span>.
                  </>
                )}
              </>
            ) : (
              translateText('features.groups.roleDetails.selectMemberToManageRoles')
            )}
          </DialogDescription>
        </ManagementDialogHeader>

        <ManagementDialogBody className="space-y-4">
          {memberPicker}
          {memberReady && (
            <div className="space-y-4">
              <div className="space-y-3">
                {sortedRoles.length > 0 ? (
                  sortedRoles.map((role: any) => {
                    const isChecked = selectedRoleIds.includes(role.id);
                    const { name, description } = localizeRoleCopy(roleScope, role, language);

                    return (
                      <FormControlLabel
                        key={role.id}
                        htmlFor={`role-${role.id}`}
                        className="hover:bg-accent flex cursor-pointer items-start gap-3 rounded-md border p-3 transition-colors"
                      >
                        <FormControlCheckbox
                          data-action-id="groups.roles.change.toggle-role"
                          id={`role-${role.id}`}
                          checked={isChecked}
                          onCheckedChange={checked =>
                            toggleRoleSelection(role.id, checked === true)
                          }
                        />
                        <div>
                          <div className="font-medium">{name}</div>
                          {description && (
                            <div className="text-muted-foreground text-xs">{description}</div>
                          )}
                        </div>
                      </FormControlLabel>
                    );
                  })
                ) : (
                  <p className="text-muted-foreground py-4 text-center text-sm">
                    {emptyRolesLabel}
                  </p>
                )}
              </div>

              <Collapsible open={rightsOpen} onOpenChange={setRightsOpen}>
                <div
                  className={featureThemeClassName('groupChangeRoleDialogThemedGradientSurface')}
                >
                  <CollapsibleTrigger asChild>
                    <Button
                      data-action-id="groups.roles.change.toggle-rights"
                      type="button"
                      variant="ghost"
                      className="hover:bg-muted/40 flex h-auto w-full items-center justify-between rounded-none px-4 py-4 text-left whitespace-normal"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 text-sm font-semibold">
                          <ShieldCheck className="h-4 w-4" />
                          {translateText('generated.inline.0665_effective_action_rights_9ecdee26')}
                        </div>
                        <p className="text-muted-foreground text-sm break-words">
                          {translateText('features.groups.roleDetails.rightsFrom', {
                            count: rightsSummary.length,
                            roles: selectedRoleNames || noSelectedRolesLabel.toLowerCase(),
                          })}
                          {translateText(
                            'generated.inline.0667_source_details_update_as_you_change_the_role__ae8c3148'
                          )}
                        </p>
                      </div>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 transition-transform ${rightsOpen ? 'rotate-180' : ''}`}
                      />
                    </Button>
                  </CollapsibleTrigger>

                  <CollapsibleContent className="border-border/70 border-t px-4 py-4">
                    <div className="space-y-4">
                      <div className="border-border/70 bg-background/70 rounded-2xl border p-4">
                        <div className="text-sm font-medium">
                          {translateText('generated.inline.0668_selected_roles_71890009')}
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2">
                          {selectedRoles.length > 0 ? (
                            selectedRoles.map((role: any) => (
                              <RoleTag
                                key={role.id}
                                roleId={role.id}
                                roleName={
                                  localizeRoleCopy(roleScope, role, language).name ||
                                  translateText('components.membershipTables.roleFallback')
                                }
                              />
                            ))
                          ) : (
                            <StatusBadge status="empty" tone="neutral">
                              {noSelectedRolesLabel}
                            </StatusBadge>
                          )}
                        </div>
                      </div>

                      <DataTable
                        columns={rightsColumns}
                        data={rightsSummary}
                        getRowId={(right: any) => right.key}
                        enablePagination={false}
                        emptyTitle={emptyRightsLabel}
                      />
                    </div>
                  </CollapsibleContent>
                </div>
              </Collapsible>
            </div>
          )}
        </ManagementDialogBody>
        <ManagementDialogFooter>
          <Button
            data-action-id="groups.roles.change.cancel"
            variant="outline"
            onClick={() => handleOpenChange(false)}
          >
            {cancelLabel}
          </Button>
          {canConfirm && (
            <Button data-action-id="groups.roles.change.confirm" onClick={handleConfirm}>
              {submitLabel}
            </Button>
          )}
        </ManagementDialogFooter>
      </ManagementDialogContent>
    </Dialog>
  );
}
