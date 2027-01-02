import { Trash2, type LucideIcon } from 'lucide-react';
import { useMemo, useState } from 'react';

import { useLanguageStore } from '@/features/shared/global-state/language.store';
import { getMembershipRoleNames } from '@/features/shared/logic/membershipRoleHelpers';
import { richTextToPlainText } from '@/features/shared/logic/richText';
import { translate as translateText } from '@/features/shared/hooks/use-translation';
import type { GroupConflictMembershipPreflight } from '@/features/groups/logic/groupConflictPreflight';
import { SmartLink } from '@/features/shared/ui/navigation/SmartLink.tsx';
import { MembershipDate } from '@/features/shared/ui/data-table/MembershipDate';
import { EntityCell, type ColumnDef } from '@/features/shared/ui/data-table';
import { TableText } from '@/features/shared/ui/data-table/TableText';
import { EntityBadge } from '@/features/shared/ui/status';
import { Avatar, AvatarFallback, AvatarImage } from '@/features/shared/ui/ui/avatar';
import { Button } from '@/features/shared/ui/ui/button';
import type { AmendmentCollaboratorsByUserRow } from '@/zero/amendments/queries';
import type { BloggersByUserRow } from '@/zero/blogs/queries';
import type { EventParticipantsByUserRow } from '@/zero/events/queries';
import type { GroupMembershipsByUserRow } from '@/zero/groups/queries';
import {
  ACTIVE_BLOG_RELATION_STATUSES,
  type FilterableRecord,
} from '../hooks/useUserMembershipsFilters';
import { DangerConfirmDialog } from '@/features/shared/ui/dialog';
import { queries } from '@/zero/queries';

type EntityKey = 'group' | 'event' | 'amendment' | 'blog';

/** Minimal display shape shared by group, event, amendment, and blog entities */
interface DisplayEntity {
  id: string;
  name?: string | null;
  title?: string | null;
  description?: unknown;
  image_url?: string | null;
}

const FALLBACK_ROLE_LABELS: Record<EntityKey, string> = {
  group: 'components.membershipTables.memberFallback',
  event: 'components.labels.participants_one',
  amendment: 'components.labels.collaborators_one',
  blog: 'common.entities.writer',
};

const ACTIVE_STATUSES: Record<EntityKey, string[]> = {
  group: ['active', 'member', 'admin', 'confirmed', 'owner'],
  event: ['active', 'member', 'admin', 'confirmed'],
  amendment: ['active', 'member', 'admin', 'collaborator'],
  blog: ACTIVE_BLOG_RELATION_STATUSES,
};

interface MembershipStatusTableProps {
  title: string;
  description: string;
  icon: LucideIcon;
  items: FilterableRecord[];
  statusType: 'invited' | 'active' | 'requested';
  entityKey: EntityKey;
  fallbackIcon: LucideIcon;
  onAccept?: (id: string) => void;
  onDecline?: (id: string) => void;
  onLeave?: (id: string) => void;
  onWithdraw?: (id: string) => void;
  getEntityHref?: (entity: DisplayEntity | null, item: FilterableRecord) => string | null;
  getAcceptPreflightInput?: (
    item: FilterableRecord
  ) => GroupConflictMembershipPreflight | null | undefined;
  userId?: string;
  searchQuery?: string;
}

import { InvitationActions } from './InvitationActions';
import { MembershipStatusTableView } from './MembershipStatusTableView';
export function MembershipStatusTable({
  title,
  description,
  icon: Icon,
  items,
  statusType,
  entityKey,
  fallbackIcon: FallbackIcon,
  onAccept,
  onDecline,
  onLeave,
  onWithdraw,
  getEntityHref,
  getAcceptPreflightInput,
  userId,
  searchQuery = '',
}: MembershipStatusTableProps) {
  const [pendingAction, setPendingAction] = useState<{
    kind: 'leave' | 'withdraw';
    id: string;
    entityName: string;
  } | null>(null);
  // Keep the cell components mounted while the confirmation opens and
  // closes so focus can return to the same action, even in a windowed list.
  const language = useLanguageStore(state => state.language);
  const { columns, getEntityData, getEntityName, getEntityImage, buildDefaultEntityHref } =
    useMemo(() => {
      const getEntityTypeLabel = (entityKey: MembershipStatusTableProps['entityKey']): string => {
        const translationKeys = {
          group: 'components.linkPreview.group',
          event: 'components.linkPreview.event',
          amendment: 'components.linkPreview.amendment',
          blog: 'components.linkPreview.blog',
        } as const;

        return translateText(translationKeys[entityKey]);
      };

      const getEntityData = (item: FilterableRecord): DisplayEntity | null => {
        switch (entityKey) {
          case 'group':
            return (item as GroupMembershipsByUserRow).group ?? null;
          case 'event':
            return (item as EventParticipantsByUserRow).event ?? null;
          case 'amendment':
            return (item as AmendmentCollaboratorsByUserRow).amendment ?? null;
          case 'blog':
            return (item as BloggersByUserRow).blog ?? null;
        }
      };

      const getEntityName = (entity: DisplayEntity | null): string => {
        const fallbackName = translateText('pages.user.memberships.sections.unknownEntity', {
          entityType: getEntityTypeLabel(entityKey),
        });
        if (!entity) return fallbackName;
        return entity.name || entity.title || fallbackName;
      };

      const getEntityImage = (entity: DisplayEntity | null): string | undefined => {
        if (!entity) return undefined;
        return entity.image_url ?? undefined;
      };

      const buildDefaultEntityHref = (entity: DisplayEntity | null): string | null => {
        if (!entity?.id) {
          return null;
        }

        switch (entityKey) {
          case 'group':
            return `/group/${entity.id}`;
          case 'event':
            return `/event/${entity.id}`;
          case 'amendment':
            return `/amendment/${entity.id}`;
          case 'blog':
            return null;
        }
      };

      const columns: ColumnDef<FilterableRecord>[] = [
        {
          id: 'entity',
          header: getEntityTypeLabel(entityKey),
          meta: { className: 'w-1/2 max-sm:px-2' },
          cell: ({ row }) => {
            const entity = getEntityData(row.original);
            const entityName = getEntityName(entity);
            const entityImage = getEntityImage(entity);
            const entityDescription =
              statusType === 'active' ? richTextToPlainText(entity?.description) : '';
            const entityHref =
              getEntityHref?.(entity, row.original) ?? buildDefaultEntityHref(entity);
            const content = (
              <EntityCell
                title={entityName}
                description={entityDescription || undefined}
                leading={
                  <Avatar data-entity-mark={entityKey} className="size-8 sm:size-10">
                    {entityImage ? <AvatarImage src={entityImage} alt={entityName} /> : null}
                    <AvatarFallback>
                      <FallbackIcon className="h-5 w-5" />
                    </AvatarFallback>
                  </Avatar>
                }
              />
            );

            if (!entityHref) {
              return content;
            }

            return (
              <SmartLink
                href={entityHref}
                className="block hover:underline"
                data-action-id="users.membership.entity.open"
              >
                {content}
              </SmartLink>
            );
          },
        },
        {
          id: 'role',
          meta: { className: 'max-sm:px-1' },
          header: translateText('generated.inline.0091_role_c3f104d1'),
          cell: ({ row }) => {
            const roleNames = getMembershipRoleNames(row.original);
            const displayRoleNames =
              roleNames.length > 0 ? roleNames : [translateText(FALLBACK_ROLE_LABELS[entityKey])];

            return (
              <div className="flex flex-wrap gap-2">
                {displayRoleNames.map((roleName, index) => (
                  <EntityBadge key={`${row.original.id}-${roleName}-${index}`} tone="accent">
                    <TableText className="max-w-[18ch]">{roleName}</TableText>
                  </EntityBadge>
                ))}
              </div>
            );
          },
        },
        {
          id: 'created',
          header:
            statusType === 'invited'
              ? translateText('generated.inline.0146_invited_53469df1')
              : statusType === 'requested'
                ? translateText('generated.inline.0147_requested_c26bf60f')
                : translateText('generated.inline.0148_joined_43a1c626'),
          cell: ({ row }) => (
            <MembershipDate
              value={row.original.created_at}
              emptyLabel={translateText('components.membershipTables.notAvailable')}
            />
          ),
        },
        {
          id: 'actions',
          header: translateText('generated.inline.0093_actions_c3cd636a'),
          meta: {
            pinToEnd: true,
            // Multi-button invitations and long translations must not cover the entity on phones.
            className:
              statusType === 'active'
                ? 'max-sm:px-2 max-[23.5rem]:static max-[23.5rem]:shadow-none'
                : 'max-sm:static max-sm:px-2 max-sm:shadow-none',
            headerClassName: 'text-right',
            cellClassName: 'text-right',
          },
          cell: ({ row }) => (
            <>
              {statusType === 'invited' ? (
                <InvitationActions
                  item={row.original}
                  onAccept={onAccept}
                  onDecline={onDecline}
                  getAcceptPreflightInput={getAcceptPreflightInput}
                />
              ) : null}
              {statusType === 'active' ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    setPendingAction({
                      kind: 'leave',
                      id: row.original.id,
                      entityName: getEntityName(getEntityData(row.original)),
                    })
                  }
                  className="max-sm:min-h-11 max-sm:px-1.5"
                  data-action-id="users.membership.leave.open"
                >
                  <Trash2 className="hidden size-4 sm:inline" />
                  <span className="sm:ml-2">
                    {translateText('generated.inline.1197_leave_7e3520a9')}
                  </span>
                </Button>
              ) : null}
              {statusType === 'requested' ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    setPendingAction({
                      kind: 'withdraw',
                      id: row.original.id,
                      entityName: getEntityName(getEntityData(row.original)),
                    })
                  }
                  data-action-id="users.membership.withdraw.open"
                >
                  <Trash2 className="h-4 w-4" />
                  <span className="ml-2">
                    {translateText('generated.inline.1198_withdraw_request_898cc3e4')}
                  </span>
                </Button>
              ) : null}
            </>
          ),
        },
      ];
      return { columns, getEntityData, getEntityName, getEntityImage, buildDefaultEntityHref };
    }, [
      entityKey,
      statusType,
      FallbackIcon,
      getAcceptPreflightInput,
      getEntityHref,
      onAccept,
      onDecline,
      language,
    ]);
  const rowsById = useMemo(() => new Map(items.map(item => [item.id, item])), [items]);
  const virtualSource = useMemo(() => {
    if (!userId) return undefined;
    const statuses = statusType === 'active' ? ACTIVE_STATUSES[entityKey] : [statusType];
    const common = {
      context: { userId, entityKey, statuses, query: searchQuery },
      historyKey: `user-${userId}-memberships-${entityKey}-${statusType}`,
      getRowKey: (row: any) => row.id,
      toStartRow: (row: any) => ({ created_at: row.created_at, id: row.id }),
      mapRow: (row: any) => rowsById.get(row.id) ?? row,
    };
    const options = ({ settled }: any) => ({ ttl: settled ? ('5m' as const) : ('none' as const) });
    if (entityKey === 'group') {
      return {
        ...common,
        getPageQuery: ({ limit, start, dir, settled }: any) => ({
          query: queries.groups.membershipPageByUser({
            userId,
            statuses,
            query: searchQuery,
            limit,
            start,
            dir,
          }) as never,
          options: options({ settled }),
        }),
        getSingleQuery: ({ id, settled }: any) => ({
          query: queries.groups.membershipById({ id }) as never,
          options: options({ settled }),
        }),
      };
    }
    if (entityKey === 'event') {
      return {
        ...common,
        getPageQuery: ({ limit, start, dir, settled }: any) => ({
          query: queries.events.participantPageByUser({
            userId,
            statuses,
            query: searchQuery,
            limit,
            start,
            dir,
          }) as never,
          options: options({ settled }),
        }),
        getSingleQuery: ({ id, settled }: any) => ({
          query: queries.events.participantById({ id }) as never,
          options: options({ settled }),
        }),
      };
    }
    if (entityKey === 'amendment') {
      return {
        ...common,
        getPageQuery: ({ limit, start, dir, settled }: any) => ({
          query: queries.amendments.collaborationPageByUser({
            userId,
            statuses,
            query: searchQuery,
            limit,
            start,
            dir,
          }) as never,
          options: options({ settled }),
        }),
        getSingleQuery: ({ id, settled }: any) => ({
          query: queries.amendments.collaboratorById({ id }) as never,
          options: options({ settled }),
        }),
      };
    }
    return {
      ...common,
      getPageQuery: ({ limit, start, dir, settled }: any) => ({
        query: queries.blogs.bloggerMembershipPageByUser({
          userId,
          statuses,
          query: searchQuery,
          limit,
          start,
          dir,
        }) as never,
        options: options({ settled }),
      }),
      getSingleQuery: ({ id, settled }: any) => ({
        query: queries.blogs.bloggerPageById({ id }) as never,
        options: options({ settled }),
      }),
    };
  }, [entityKey, rowsById, searchQuery, statusType, userId]);
  return (
    <>
      <MembershipStatusTableView
        title={title}
        description={description}
        Icon={Icon}
        items={items}
        statusType={statusType}
        entityKey={entityKey}
        FallbackIcon={FallbackIcon}
        onAccept={onAccept}
        onDecline={onDecline}
        onLeave={onLeave}
        onWithdraw={onWithdraw}
        getEntityHref={getEntityHref}
        getAcceptPreflightInput={getAcceptPreflightInput}
        getEntityData={getEntityData}
        getEntityName={getEntityName}
        getEntityImage={getEntityImage}
        buildDefaultEntityHref={buildDefaultEntityHref}
        columns={columns}
        virtualSource={virtualSource}
      />
      <DangerConfirmDialog
        open={pendingAction !== null}
        onOpenChange={open => {
          if (!open) setPendingAction(null);
        }}
        title={translateText(
          pendingAction?.kind === 'withdraw'
            ? 'pages.user.memberships.confirmations.withdrawTitle'
            : 'pages.user.memberships.confirmations.leaveTitle'
        )}
        description={translateText(
          pendingAction?.kind === 'withdraw'
            ? 'pages.user.memberships.confirmations.withdrawDescription'
            : 'pages.user.memberships.confirmations.leaveDescription',
          { name: pendingAction?.entityName ?? '' }
        )}
        cancelLabel={translateText('common.actions.cancel')}
        confirmLabel={translateText(
          pendingAction?.kind === 'withdraw'
            ? 'pages.user.memberships.confirmations.withdrawConfirm'
            : 'pages.user.memberships.confirmations.leaveConfirm'
        )}
        onConfirm={() => {
          if (!pendingAction) return;
          if (pendingAction.kind === 'withdraw') {
            onWithdraw?.(pendingAction.id);
          } else {
            onLeave?.(pendingAction.id);
          }
          setPendingAction(null);
        }}
      />
    </>
  );
}
