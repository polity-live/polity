'use client';

import { useId } from 'react';
import { featureThemeClassName } from '@/features/shared/theme';
import {
  FormControlLabel,
  FormControlSelect,
  FormControlSelectContent,
  FormControlSelectItem,
  FormControlSelectTrigger,
  FormControlSelectValue,
} from '@/features/shared/ui/form';
import { Button } from '@/features/shared/ui/ui/button';
import { Dialog, DialogDescription, DialogTitle } from '@/features/shared/ui/ui/dialog';
import {
  ManagementDialogBody,
  ManagementDialogContent,
  ManagementDialogFooter,
  ManagementDialogHeader,
} from '@/features/shared/ui/dialog/ManagementDialog';
import { Popover, PopoverContent, PopoverTrigger } from '@/features/shared/ui/ui/popover';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/features/shared/ui/ui/command';
import { Avatar, AvatarFallback, AvatarImage } from '@/features/shared/ui/ui/avatar';
import { Check, ChevronsUpDown } from 'lucide-react';
import { cn } from '@/features/shared/utils/utils';
import { translate as translateText } from '@/features/shared/hooks/use-translation';
export interface AssignHolderDialogViewProps {
  open: any;
  onOpenChange: any;
  role: any;
  groupId: any;
  onAssign: any;
  searchQuery: any;
  setSearchQuery: any;
  popoverOpen: any;
  setPopoverOpen: any;
  selectedUserId: any;
  setSelectedUserId: any;
  reason: any;
  setReason: any;
  submitting?: boolean;
  members: any[];
  currentHolder: any;
  isElectedRole: any;
  filteredMembers: any[];
  selectedMember: any;
  handleSubmit: any;
}

function memberDisplayName(user: {
  first_name?: string | null;
  last_name?: string | null;
  handle?: string | null;
  email?: string | null;
}) {
  return [user.first_name, user.last_name].filter(Boolean).join(' ') || user.handle || user.email;
}

export function AssignHolderDialogView({
  open,
  onOpenChange,
  role,
  searchQuery,
  setSearchQuery,
  popoverOpen,
  setPopoverOpen,
  selectedUserId,
  setSelectedUserId,
  reason,
  setReason,
  submitting,
  currentHolder,
  isElectedRole,
  filteredMembers,
  selectedMember,
  handleSubmit,
}: AssignHolderDialogViewProps) {
  const formId = useId();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <ManagementDialogContent desktopSize="selection">
        <ManagementDialogHeader>
          <DialogTitle>
            {translateText('generated.inline.0646_assign_incumbent_d397e41f')}
          </DialogTitle>
          <DialogDescription>
            {isElectedRole
              ? translateText(
                  'generated.inline.0074_title_is_an_elected_role_and_must_be_filled_t_7c021fe4',
                  { title: role?.title }
                )
              : currentHolder
                ? translateText(
                    'generated.inline.0075_replace_the_current_holder_of_title_with_a_ne_371157b0',
                    { title: role?.title }
                  )
                : translateText(
                    'generated.inline.0076_assign_a_member_to_the_title_role_5e150f05',
                    { title: role?.title }
                  )}
          </DialogDescription>
        </ManagementDialogHeader>
        <ManagementDialogBody>
          <form
            id={formId}
            className="space-y-4"
            data-action-scope="presentation"
            aria-busy={submitting}
            onSubmit={handleSubmit}
          >
            {isElectedRole && (
              <div className={featureThemeClassName('groupAssignHolderDialogInfoBadge')}>
                {translateText(
                  'generated.inline.0647_start_or_complete_an_election_to_assign_this__b960eee5'
                )}
              </div>
            )}
            {currentHolder && (
              <div className={featureThemeClassName('groupAssignHolderDialogWarningSurface')}>
                <div className="flex items-center gap-2">
                  <Avatar className="h-8 w-8">
                    <AvatarImage src={currentHolder.avatar ?? undefined} />
                    <AvatarFallback>
                      {currentHolder.first_name?.[0] || currentHolder.handle?.[0] || 'U'}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex-1">
                    <div className="text-sm font-medium">
                      {translateText('generated.inline.0648_current_19889c90')}
                      {currentHolder.first_name || currentHolder.handle}
                    </div>
                    <div className="text-muted-foreground text-xs">
                      {translateText('generated.inline.0649_will_be_replaced_07522d9b')}
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <FormControlLabel htmlFor="holder-select">
                {translateText('generated.inline.0650_select_member_09555414')}
                <span className="text-destructive">*</span>
              </FormControlLabel>
              <Popover open={popoverOpen} onOpenChange={setPopoverOpen}>
                <PopoverTrigger asChild>
                  <Button
                    data-action-id="groups.roles.holder.open-member-picker"
                    id="holder-select"
                    variant="outline"
                    role="combobox"
                    type="button"
                    aria-expanded={popoverOpen}
                    disabled={isElectedRole || submitting}
                    className="w-full justify-between"
                  >
                    {selectedMember?.user ? (
                      <div className="flex items-center gap-2">
                        <Avatar className="h-6 w-6">
                          <AvatarImage src={selectedMember.user.avatar ?? undefined} />
                          <AvatarFallback>
                            {selectedMember.user.first_name?.[0] ||
                              selectedMember.user.handle?.[0] ||
                              'U'}
                          </AvatarFallback>
                        </Avatar>
                        <span>{memberDisplayName(selectedMember.user)}</span>
                      </div>
                    ) : (
                      <span className="text-muted-foreground">
                        {translateText('generated.inline.0651_select_a_member_e6903be4')}
                      </span>
                    )}
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-(--radix-popover-trigger-width) p-0">
                  <Command shouldFilter={false}>
                    <CommandInput
                      placeholder={translateText('generated.inline.0652_search_members_c698311c')}
                      value={searchQuery}
                      onValueChange={setSearchQuery}
                    />
                    <CommandList className="max-h-[min(300px,max(2.5rem,calc(var(--radix-popover-content-available-height)_-_2.75rem)))]">
                      <CommandEmpty>
                        {translateText('generated.inline.0653_no_members_found_c02a8c65')}
                      </CommandEmpty>
                      <CommandGroup>
                        {filteredMembers.map((membership: any) => {
                          const user = membership.user;
                          if (!user) return null;
                          const displayName = memberDisplayName(user);
                          return (
                            <CommandItem
                              data-action-id="groups.roles.holder.choose-member"
                              key={user.id}
                              value={user.id}
                              onSelect={value => {
                                setSelectedUserId(value);
                                setPopoverOpen(false);
                              }}
                            >
                              <Check
                                className={cn(
                                  'mr-2 h-4 w-4',
                                  selectedUserId === user.id ? 'opacity-100' : 'opacity-0'
                                )}
                              />
                              <Avatar className="mr-2 h-8 w-8">
                                <AvatarImage src={user.avatar ?? undefined} />
                                <AvatarFallback>{displayName?.[0] || 'U'}</AvatarFallback>
                              </Avatar>
                              <div className="flex min-w-0 flex-col [overflow-wrap:anywhere]">
                                <span className="font-medium">{displayName}</span>
                                {user.handle && (
                                  <span className="text-muted-foreground text-xs">
                                    @{user.handle}
                                  </span>
                                )}
                              </div>
                            </CommandItem>
                          );
                        })}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            </div>

            <div className="space-y-2">
              <FormControlLabel htmlFor="assignment-reason">
                {translateText('generated.inline.0654_assignment_reason_74518646')}
              </FormControlLabel>
              <FormControlSelect
                data-action-scope="presentation"
                value={reason}
                onValueChange={value => setReason(value as 'elected' | 'appointed')}
                disabled={isElectedRole || submitting}
              >
                <FormControlSelectTrigger
                  data-action-id="groups.roles.holder.open-reason"
                  id="assignment-reason"
                >
                  <FormControlSelectValue />
                </FormControlSelectTrigger>
                <FormControlSelectContent>
                  <FormControlSelectItem
                    data-action-id="groups.roles.holder.choose-appointed"
                    value="appointed"
                  >
                    {translateText('generated.inline.0655_appointed_9f51a760')}
                  </FormControlSelectItem>
                  <FormControlSelectItem
                    data-action-id="groups.roles.holder.choose-elected"
                    value="elected"
                  >
                    {translateText('generated.inline.0656_elected_27d35d1d')}
                  </FormControlSelectItem>
                </FormControlSelectContent>
              </FormControlSelect>
              <p className="text-muted-foreground text-xs">
                {translateText(
                  'generated.inline.0657_this_will_be_recorded_in_the_role_s_history_2bd38069'
                )}
              </p>
            </div>
          </form>
        </ManagementDialogBody>
        <ManagementDialogFooter>
          <Button
            data-action-id="groups.roles.holder.cancel"
            data-action-kind="interaction"
            type="button"
            variant="outline"
            disabled={submitting}
            onClick={() => onOpenChange(false)}
          >
            {isElectedRole
              ? translateText('generated.inline.0088_close_bbfa773e')
              : translateText('generated.inline.0089_cancel_77dfd213')}
          </Button>
          {!isElectedRole && (
            <Button
              data-action-id="groups.roles.holder.submit"
              type="submit"
              form={formId}
              disabled={submitting}
            >
              {currentHolder
                ? translateText('generated.inline.0090_replace_holder_da55b9f7')
                : translateText('generated.inline.0091_assign_holder_2a88e099')}
            </Button>
          )}
        </ManagementDialogFooter>
      </ManagementDialogContent>
    </Dialog>
  );
}
