import { TableText } from '@/features/shared/ui/data-table/TableText';
/**
 * Pending Invitations Table Component
 *
 * Displays pending invitations that haven't been accepted yet.
 */

import { useMemo, type CSSProperties } from 'react';
import { Link } from '@tanstack/react-router';
import { Avatar, AvatarFallback, AvatarImage } from '@/features/shared/ui/ui/avatar';
import {
  DataTable,
  VirtualDataTable,
  TableActionIconButton,
  type ColumnDef,
  type VirtualDataTableSource,
} from '@/features/shared/ui/data-table';
import { EntityBadge } from '@/features/shared/ui/status';
import { Trash2, UserPlus } from 'lucide-react';
import { getMembershipDisplayRoles } from '../logic/buildMembershipRightsSummary';
import { getMembershipProvenanceDisplayLabel } from '../logic/membershipComposition';
import type { ParticipationLike } from '@/features/shared/types/participation';
import { MembershipDate } from '@/features/shared/ui/data-table/MembershipDate';
import { RoleTag } from './RoleTag';
import { translate as translateText } from '@/features/shared/hooks/use-translation';
import { ManagementSection } from '@/features/shared/ui/form';
import { CountBadge } from '@/features/shared/ui/status';

interface PendingInvitationsTableProps<TParticipation extends ParticipationLike> {
  invitations: TParticipation[];
  onWithdraw: (membershipId: string, userId: string) => void;
  title?: string;
  description?: string;
  roleColumnLabel?: string;
  dateColumnLabel?: string;
  fallbackRoleLabel?: string;
  withdrawActionLabel?: string;
  showBaseGroupColumn?: boolean;
  virtualSource?: VirtualDataTableSource<TParticipation, any, any>;
}

export function PendingInvitationsTable<TParticipation extends ParticipationLike>({
  invitations,
  onWithdraw,
  title = translateText('generated.inline.0102_pending_invitations_12c1d759'),
  description = translateText(
    'generated.inline.0103_users_who_have_been_invited_but_haven_t_accep_6522078d'
  ),
  roleColumnLabel = translateText('generated.inline.0104_invited_role_e219a54b'),
  dateColumnLabel = translateText('features.groups.memberships.guestStatuses.invited'),
  fallbackRoleLabel = translateText('components.membershipTables.memberFallback'),
  withdrawActionLabel = translateText('generated.inline.0105_withdraw_invitation_0beb2d10'),
  showBaseGroupColumn = false,
  virtualSource,
}: PendingInvitationsTableProps<TParticipation>) {
  const directWithoutPathLabel = translateText(
    'features.groups.memberships.composition.directWithoutPath',
    'Direct / no path'
  );
  const renderBaseGroupTag = (membership: TParticipation) => {
    const label = getMembershipProvenanceDisplayLabel(membership, 'baseGroup', {
      directWithoutPathLabel,
    });

    if (!membership.baseGroup?.id) {
      return <span className="text-muted-foreground">{label}</span>;
    }

    return (
      <EntityBadge asChild tone="info" className="hover:opacity-90">
        <Link to="/group/$id" params={{ id: membership.baseGroup.id }}>
          <TableText>{label}</TableText>
        </Link>
      </EntityBadge>
    );
  };
  const baseGroupColumns: ColumnDef<TParticipation>[] = showBaseGroupColumn
    ? [
        {
          id: 'baseGroup',
          header: translateText('components.tableColumns.baseGroup', 'Base group'),
          cell: ({ row }) => renderBaseGroupTag(row.original),
        },
      ]
    : [];
  const columns = useMemo<ColumnDef<TParticipation>[]>(
    () => [
      {
        id: 'user',
        header: translateText('generated.inline.0090_user_9f8a2389'),
        accessorFn: membership =>
          [membership.user?.first_name, membership.user?.last_name].filter(Boolean).join(' ') ||
          translateText('components.memberRightsDialog.unknownUser'),
        cell: ({ row }) => {
          const membership = row.original;
          const user = membership.user;
          const userName =
            [user?.first_name, user?.last_name].filter(Boolean).join(' ') ||
            translateText('components.memberRightsDialog.unknownUser');
          const userAvatar = user?.avatar || '';
          const userHandle = user?.handle || '';
          const avatar = (
            <Avatar aria-hidden="true" className="h-10 w-10 shrink-0">
              <AvatarImage src={userAvatar} alt="" />
              <AvatarFallback>
                {userName
                  .split(' ')
                  .map((n: string) => n[0])
                  .join('')
                  .toUpperCase()}
              </AvatarFallback>
            </Avatar>
          );
          const userContent = (
            <>
              {avatar}
              <div>
                <TableText className="font-medium">{userName}</TableText>
                {userHandle ? (
                  <TableText className="text-muted-foreground text-sm">{`@${userHandle}`}</TableText>
                ) : null}
              </div>
            </>
          );

          return user?.id ? (
            <Link to="/user/$id" params={{ id: user.id }} className="group flex items-center gap-3">
              {userContent}
            </Link>
          ) : (
            <div className="flex items-center gap-3">{userContent}</div>
          );
        },
      },
      {
        id: 'role',
        header: roleColumnLabel,
        cell: ({ row }) => {
          const membership = row.original;
          const invitedRoles = getMembershipDisplayRoles(membership);

          return (
            <div className="flex flex-wrap gap-2">
              {invitedRoles.length > 0 ? (
                invitedRoles.map(role => (
                  <RoleTag key={role.id} roleId={role.id} roleName={role.name || 'Role'} />
                ))
              ) : (
                <RoleTag fallbackKey={`invite-${membership.id}`}>{fallbackRoleLabel}</RoleTag>
              )}
            </div>
          );
        },
      },
      ...baseGroupColumns,
      {
        id: 'createdAt',
        header: dateColumnLabel,
        accessorFn: membership => membership.created_at ?? '',
        cell: ({ row }) => (
          <MembershipDate
            value={row.original.created_at}
            emptyLabel={translateText('components.membershipTables.notAvailable')}
          />
        ),
      },
      {
        id: 'actions',
        header: () => (
          <span className="block text-right">
            {translateText('generated.inline.0093_actions_c3cd636a')}
          </span>
        ),
        meta: { pinToEnd: true },
        cell: ({ row }) => {
          const membership = row.original;
          const userId = membership.user?.id;

          return (
            <div className="flex justify-end">
              <TableActionIconButton
                data-action-id="groups.invitations.withdraw.pending"
                label={withdrawActionLabel}
                icon={<Trash2 className="h-4 w-4" />}
                variant="ghost"
                destructive
                disabled={!userId}
                onClick={() => userId && onWithdraw(membership.id, userId)}
              />
            </div>
          );
        },
      },
    ],
    [
      baseGroupColumns,
      dateColumnLabel,
      fallbackRoleLabel,
      onWithdraw,
      roleColumnLabel,
      withdrawActionLabel,
    ]
  );

  if (invitations.length === 0) {
    return null;
  }

  return (
    <ManagementSection
      data-roster="pending"
      className="civic-load-card-reveal space-y-3"
      style={{ '--civic-load-index': 1 } as CSSProperties}
      title={
        <span className="flex items-center gap-2">
          <UserPlus className="h-5 w-5" />
          {title}
          <CountBadge count={invitations.length} />
        </span>
      }
      description={description}
    >
      {virtualSource ? (
        <VirtualDataTable
          ariaLabel={title}
          columns={columns}
          source={virtualSource}
          tableClassName="[&_td:last-child]:text-right"
        />
      ) : (
        <DataTable
          ariaLabel={title}
          columns={columns}
          data={invitations}
          getRowId={membership => membership.id}
          enablePagination={false}
          tableClassName="[&_td:last-child]:text-right"
        />
      )}
    </ManagementSection>
  );
}
