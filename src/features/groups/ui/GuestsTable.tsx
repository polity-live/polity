import { TableText } from '@/features/shared/ui/data-table/TableText';
import { Link } from '@tanstack/react-router';
import type { CSSProperties } from 'react';
import { Check, Trash2, UserRoundCheck } from 'lucide-react';

import { translate as translateText } from '@/features/shared/hooks/use-translation';
import { getMembershipProvenanceDisplayLabel } from '@/features/groups/logic/membershipComposition';
import type { ParticipationProvenanceGroupLike } from '@/features/shared/types/participation';
import {
  DataTable,
  VirtualDataTable,
  EntityCell,
  TableActionIconButton,
  type ColumnDef,
  type VirtualDataTableSource,
} from '@/features/shared/ui/data-table';
import { EntityBadge, StatusBadge } from '@/features/shared/ui/status';
import { Avatar, AvatarFallback, AvatarImage } from '@/features/shared/ui/ui/avatar';
import { RoleTag } from './RoleTag';
import { ManagementSection } from '@/features/shared/ui/form';
import { CountBadge } from '@/features/shared/ui/status';

interface GuestAccessRoleLike {
  id?: string | null;
  name?: string | null;
}

interface GuestAccessUserLike {
  id?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  email?: string | null;
}

interface GuestAccessLike {
  id: string;
  status?: string | null;
  user?: GuestAccessUserLike | null;
  roles?: GuestAccessRoleLike[] | null;
  partGroup?: ParticipationProvenanceGroupLike | null;
  baseGroup?: ParticipationProvenanceGroupLike | null;
  provenanceBucketLabel?: string | null;
}

interface GuestsTableProps<TGuestAccess extends GuestAccessLike> {
  guests: readonly TGuestAccess[];
  onApprove?: (guestAccessId: string) => void;
  onRevoke?: (guestAccessId: string) => void;
  title?: string;
  description?: string;
  showBaseGroupColumn?: boolean;
  virtualSource?: VirtualDataTableSource<TGuestAccess, any, any>;
}

function getGuestDisplayName(user: GuestAccessUserLike | null | undefined) {
  if (!user) {
    return translateText('components.memberRightsDialog.unknownUser');
  }

  return (
    [user.first_name, user.last_name].filter(Boolean).join(' ') ||
    user.email ||
    translateText('components.memberRightsDialog.unknownUser')
  );
}

function getGuestStatusLabel(status: string | null | undefined) {
  switch (status) {
    case 'active':
    case 'invited':
    case 'requested':
      return translateText(`features.groups.memberships.guestStatuses.${status}`);
    default:
      return translateText('features.groups.memberships.guestStatuses.unknown');
  }
}

function GuestUserCell({ user }: { user: GuestAccessUserLike | null | undefined }) {
  const userName = getGuestDisplayName(user);
  const userEmail = user?.email || undefined;
  const userId = user?.id || null;
  const initials = userName
    .split(' ')
    .map(namePart => namePart[0])
    .join('')
    .toUpperCase();
  const content = (
    <EntityCell
      title={<span className={userId ? 'group-hover:underline' : undefined}>{userName}</span>}
      description={userEmail}
      leading={
        <Avatar className="h-10 w-10">
          <AvatarImage src="" alt={userName} />
          <AvatarFallback>{initials}</AvatarFallback>
        </Avatar>
      }
    />
  );

  if (!userId) {
    return content;
  }

  return (
    <Link to="/user/$id" params={{ id: userId }} className="group block text-left">
      {content}
    </Link>
  );
}

export function GuestsTable<TGuestAccess extends GuestAccessLike>({
  guests,
  onApprove,
  onRevoke,
  title = translateText('generated.inline.0085_guest_access_44eeebf7'),
  description = translateText(
    'generated.inline.0086_users_with_guest_roles_and_access_rights_6ef79881'
  ),
  showBaseGroupColumn = false,
  virtualSource,
}: GuestsTableProps<TGuestAccess>) {
  const directWithoutPathLabel = translateText(
    'features.groups.memberships.composition.directWithoutPath',
    'Direct / no path'
  );
  const renderBaseGroupTag = (guest: TGuestAccess) => {
    const label = getMembershipProvenanceDisplayLabel(guest, 'baseGroup', {
      directWithoutPathLabel,
    });

    if (!guest.baseGroup?.id) {
      return <span className="text-muted-foreground">{label}</span>;
    }

    return (
      <EntityBadge asChild tone="info" className="hover:opacity-90">
        <Link to="/group/$id" params={{ id: guest.baseGroup.id }}>
          <TableText>{label}</TableText>
        </Link>
      </EntityBadge>
    );
  };
  const baseGroupColumns: ColumnDef<TGuestAccess>[] = showBaseGroupColumn
    ? [
        {
          id: 'baseGroup',
          header: () => translateText('components.tableColumns.baseGroup', 'Base group'),
          cell: ({ row }) => renderBaseGroupTag(row.original),
        },
      ]
    : [];
  const columns: ColumnDef<TGuestAccess>[] = [
    {
      id: 'user',
      header: translateText('generated.inline.0090_user_9f8a2389'),
      cell: ({ row }) => <GuestUserCell user={row.original.user} />,
    },
    {
      id: 'status',
      header: translateText('generated.inline.0688_status_bae7d5be'),
      cell: ({ row }) => (
        <StatusBadge status={row.original.status}>
          {getGuestStatusLabel(row.original.status)}
        </StatusBadge>
      ),
    },
    {
      id: 'roles',
      header: translateText('generated.inline.0689_roles_47dcc27d'),
      cell: ({ row }) => {
        const guest = row.original;
        const roles = guest.roles ?? [];

        return (
          <div className="flex flex-wrap gap-2">
            {roles.length > 0 ? (
              roles.map(role => (
                <RoleTag
                  key={role.id ?? `${guest.id}-${role.name ?? 'role'}`}
                  roleId={role.id}
                  roleName={role.name || 'Role'}
                />
              ))
            ) : (
              <RoleTag fallbackKey={`guest-${guest.id}`}>
                {translateText('generated.inline.0690_no_guest_role_0a807d70')}
              </RoleTag>
            )}
          </div>
        );
      },
    },
    ...baseGroupColumns,
    {
      id: 'actions',
      header: translateText('generated.inline.0093_actions_c3cd636a'),
      meta: {
        pinToEnd: true,
        headerClassName: 'text-right',
        cellClassName: 'text-right',
      },
      cell: ({ row }) => {
        const guest = row.original;
        const revokeLabel =
          guest.status === 'requested'
            ? translateText('generated.inline.0099_reject_2b03b592')
            : translateText('generated.inline.0100_revoke_0be72075');

        return (
          <div className="flex justify-end gap-2">
            {guest.status === 'requested' && onApprove ? (
              <TableActionIconButton
                data-action-id="groups.guests.approve.request"
                label={translateText('generated.inline.0691_approve_7b2c7f14')}
                icon={<Check className="h-4 w-4" />}
                variant="default"
                onClick={() => onApprove(guest.id)}
              />
            ) : null}
            {onRevoke ? (
              <TableActionIconButton
                data-action-id="groups.guests.revoke.access"
                label={revokeLabel}
                icon={<Trash2 className="h-4 w-4" />}
                destructive
                onClick={() => onRevoke(guest.id)}
              />
            ) : null}
          </div>
        );
      },
    },
  ];

  return (
    <ManagementSection
      className="civic-load-card-reveal space-y-3"
      style={{ '--civic-load-index': 3 } as CSSProperties}
      title={
        <span className="flex items-center gap-2">
          <UserRoundCheck className="h-5 w-5" />
          {title}
          {virtualSource ? null : <CountBadge count={guests.length} />}
        </span>
      }
      description={description}
    >
      {virtualSource ? (
        <VirtualDataTable
          ariaLabel={title}
          columns={columns}
          source={virtualSource}
          emptyTitle={translateText('generated.inline.0687_no_guests_yet_a19e5185')}
        />
      ) : (
        <DataTable
          ariaLabel={title}
          columns={columns}
          data={[...guests]}
          getRowId={guest => guest.id}
          enablePagination={false}
          emptyTitle={translateText('generated.inline.0687_no_guests_yet_a19e5185')}
        />
      )}
    </ManagementSection>
  );
}
