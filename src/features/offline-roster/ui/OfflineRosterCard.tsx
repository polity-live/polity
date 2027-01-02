'use client';

import { TableText } from '@/features/shared/ui/data-table/TableText';
import { featureThemeClassName } from '@/features/shared/theme';
import { Link } from '@tanstack/react-router';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Avatar, AvatarFallback, AvatarImage } from '@/features/shared/ui/ui/avatar';
import { Button } from '@/features/shared/ui/ui/button';
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/features/shared/ui/ui/dialog';
import { ScrollArea } from '@/features/shared/ui/ui/scroll-area';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/features/shared/ui/ui/tabs';
import { TypeaheadSearch } from '@/features/shared/ui/typeahead';
import { cn } from '@/features/shared/utils/utils';
import { UserTableCell } from '@/features/shared/ui/data-table';
import { RoleTag } from '@/features/groups/ui/RoleTag';
import { DataTable, TableActionIconButton, type ColumnDef } from '@/features/shared/ui/data-table';
import {
  FileInputField,
  FormFieldShell,
  ManagementSection,
  TextField,
} from '@/features/shared/ui/form';
import { ScrollableDialogContent } from '@/features/shared/ui/dialog';
import {
  ManagementDialogBody,
  ManagementDialogContent,
  ManagementDialogFooter,
  ManagementDialogHeader,
} from '@/features/shared/ui/dialog/ManagementDialog';
import { CountBadge, EntityBadge, StatusBadge } from '@/features/shared/ui/status';
import {
  ArrowUpDown,
  Check,
  CircleCheck,
  CircleX,
  Eye,
  Link2,
  Pencil,
  Trash2,
  Upload,
  UserRoundPlus,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { translate as translateText } from '@/features/shared/hooks/use-translation';
import {
  useOfflineRosterCardController,
  type OfflineRosterCardController,
} from '../hooks/useOfflineRosterCardController';
import type {
  DraftRosterEntry,
  OfflineRosterCardProps,
  OfflineRosterConnectedUser,
  OfflineRosterGroupReference,
  OfflineRosterRow,
} from '../types';

export type {
  OfflineRosterCandidateUser,
  OfflineRosterCardProps,
  OfflineRosterGroupReference,
  OfflineRosterRow,
} from '../types';

function getUserDisplayName(user: OfflineRosterConnectedUser) {
  return (
    `${user.first_name || ''} ${user.last_name || ''}`.trim() || user.handle || user.email || 'User'
  );
}

function getInitials(firstName?: string | null, lastName?: string | null) {
  return `${firstName?.[0] || ''}${lastName?.[0] || ''}`.trim().toUpperCase() || 'U';
}

function ConnectedUserChip({ user }: { user: OfflineRosterConnectedUser }) {
  const displayName = getUserDisplayName(user);

  return (
    <EntityBadge asChild tone="info" className="h-auto gap-2 px-2 py-1 hover:opacity-90">
      <Link to="/user/$id" params={{ id: user.id }}>
        <Avatar className="h-5 w-5">
          <AvatarImage src={user.avatar ?? undefined} alt={displayName} />
          <AvatarFallback className={featureThemeClassName('agendaAccreditationSectionThemedText')}>
            {getInitials(user.first_name, user.last_name)}
          </AvatarFallback>
        </Avatar>
        <TableText>{displayName}</TableText>
      </Link>
    </EntityBadge>
  );
}

function ProvenanceTag({
  group,
  fallbackLabel,
}: {
  group?: OfflineRosterGroupReference | null;
  fallbackLabel?: string;
}) {
  if (!group?.id) {
    return <span className="text-muted-foreground">{fallbackLabel || '-'}</span>;
  }

  return (
    <EntityBadge asChild tone="accent" className="hover:opacity-90">
      <Link to="/group/$id" params={{ id: group.id }}>
        {group.name || fallbackLabel || translateText('generated.inline.0094_group_171a0606')}
      </Link>
    </EntityBadge>
  );
}

export function OfflineRosterCard(props: OfflineRosterCardProps) {
  const controller = useOfflineRosterCardController({
    rows: props.rows,
    connectedUserCandidates: props.connectedUserCandidates,
    onCreate: props.onCreate,
    onImport: props.onImport,
    onConnect: props.onConnect,
    onEdit: props.onEdit,
    onDelete: props.onDelete,
    onSetParticipationStatus: props.onSetParticipationStatus,
    onToggleChannel: props.onToggleChannel,
  });

  return <OfflineRosterCardView {...props} controller={controller} />;
}

interface OfflineRosterCardViewProps extends OfflineRosterCardProps {
  controller: OfflineRosterCardController;
}

function OfflineRosterCardView({
  title,
  description,
  rows,
  showManageButton = false,
  showProvenanceColumns = false,
  showPartGroupColumn = false,
  showBaseGroupColumn = false,
  manageButtonLabel = translateText('generated.inline.0132_manage_non_signed_up_users_a17fc54c'),
  tableVariant = 'default',
  fallbackRoleLabel = '-',
  manageDialogTitle,
  manageDialogDescription,
  emptyStateLabel = translateText(
    'generated.inline.0133_no_offline_or_hybrid_users_have_been_added_ye_b4634e1a'
  ),
  onOpenRightsDialog,
  onOpenChangeRoleDialog,
  controller,
}: OfflineRosterCardViewProps) {
  const {
    manageOpen,
    setManageOpen,
    manageTab,
    setManageTab,
    editRow,
    setEditRow,
    connectRow,
    setConnectRow,
    singleDraft,
    setSingleDraft,
    editDraft,
    setEditDraft,
    selectedConnectedUser,
    setSelectedConnectedUser,
    csvPreviewRows,
    csvFeedback,
    isSubmitting,
    manageSubmitStatus,
    isDraggingCsv,
    setIsDraggingCsv,
    fileInputId,
    fileInputRef,
    sortedRows,
    connectItems,
    showRolesColumn,
    showConnectedUserColumn,
    handleCloseManageDialog,
    readCsvFile,
    handleCsvDrop,
    handleCreateSingle,
    handleImportCsv,
    handleConnect,
    handleSaveEdit,
    handleDelete,
    handleSetParticipationStatus,
    handleToggleChannel,
    openEditRow,
  } = controller;
  const reducedMotion = useReducedMotion();
  const shouldShowPartGroupColumn = showProvenanceColumns || showPartGroupColumn;
  const shouldShowBaseGroupColumn = showProvenanceColumns || showBaseGroupColumn;

  const renderReasonCell = (row: OfflineRosterRow) => (
    <div className="space-y-2">
      <TableText data-absent-reason={!row.reasonNotSignedUp || undefined}>
        {row.reasonNotSignedUp || '-'}
      </TableText>
      {row.attendanceStatus ? (
        <div className="flex flex-wrap gap-2">
          <StatusBadge status={row.attendanceStatus}>
            {row.attendanceStatus === 'confirmed'
              ? translateText('generated.inline.0120_participation_confirmed_e2ee357b')
              : translateText('generated.inline.0121_participation_listed_84952d30')}
          </StatusBadge>
          {row.participationChannel ? (
            <StatusBadge status={row.participationChannel} tone="outline">
              {row.participationChannel === 'offline'
                ? translateText('generated.inline.0122_offline_channel_8775eb7b')
                : translateText('generated.inline.0123_online_channel_368ecb25')}
            </StatusBadge>
          ) : null}
        </div>
      ) : null}
    </div>
  );

  const renderRowActions = (row: OfflineRosterRow) => {
    const nextChannel = row.participationChannel === 'offline' ? 'online' : 'offline';
    const rightsLabel = translateText('generated.inline.0133_rights_db94ff6b');
    const manageRolesLabel = translateText('generated.inline.0947_manage_roles_5f9b8531');
    const confirmLabel = translateText('generated.inline.0948_confirm_04a21221');
    const withdrawLabel = translateText('generated.inline.0949_withdraw_confirmation_ed1f407d');
    const setChannelLabel =
      nextChannel === 'offline'
        ? translateText('generated.inline.0124_set_offline_8b45cb62')
        : translateText('generated.inline.0125_set_online_5ac7fe77');
    const connectLabel = translateText('generated.inline.0950_connect_b65463cb');
    const editLabel = translateText('generated.inline.0729_edit_5301648d');
    const deleteLabel = translateText('generated.inline.0537_delete_f6fdbe48');

    return (
      <div className="flex flex-wrap justify-end gap-2">
        {row.canViewRights ? (
          <TableActionIconButton
            data-action-id="offline-roster.row.rights.open"
            label={rightsLabel}
            icon={<Eye className="h-4 w-4" />}
            onClick={() => onOpenRightsDialog?.(row)}
          />
        ) : null}
        {row.canManageRoles ? (
          <TableActionIconButton
            data-action-id="offline-roster.row.roles.open"
            label={manageRolesLabel}
            icon={<ArrowUpDown className="h-4 w-4" />}
            variant="outline"
            onClick={() => onOpenChangeRoleDialog?.(row)}
          />
        ) : null}
        {row.canConfirmParticipation ? (
          <TableActionIconButton
            data-action-id="offline-roster.row.participation.confirm"
            label={confirmLabel}
            icon={<Check className="h-4 w-4" />}
            variant="outline"
            onClick={() => void handleSetParticipationStatus(row, 'confirmed')}
          />
        ) : null}
        {row.canWithdrawParticipation ? (
          <TableActionIconButton
            data-action-id="offline-roster.row.participation.withdraw"
            label={withdrawLabel}
            icon={<CircleX className="h-4 w-4" />}
            variant="outline"
            onClick={() => void handleSetParticipationStatus(row, 'listed')}
          />
        ) : null}
        {row.canToggleChannel ? (
          <TableActionIconButton
            data-action-id="offline-roster.row.channel.toggle"
            label={setChannelLabel}
            icon={
              nextChannel === 'offline' ? (
                <WifiOff className="h-4 w-4" />
              ) : (
                <Wifi className="h-4 w-4" />
              )
            }
            variant="outline"
            onClick={() => void handleToggleChannel(row, nextChannel)}
          />
        ) : null}
        {row.canConnect ? (
          <TableActionIconButton
            data-action-id="offline-roster.row.connection.open"
            label={connectLabel}
            icon={<Link2 className="h-4 w-4" />}
            variant="outline"
            onClick={() => setConnectRow(row)}
          />
        ) : null}
        {row.canEdit ? (
          <TableActionIconButton
            data-action-id="offline-roster.row.edit.open"
            label={editLabel}
            icon={<Pencil className="h-4 w-4" />}
            onClick={() => openEditRow(row)}
          />
        ) : null}
        {row.canDelete ? (
          <TableActionIconButton
            data-action-id="offline-roster.row.delete"
            label={deleteLabel}
            icon={<Trash2 className="h-4 w-4" />}
            destructive
            onClick={() => void handleDelete(row)}
          />
        ) : null}
      </div>
    );
  };

  const renderConnectedUserCell = (row: OfflineRosterRow) =>
    row.connectedUser ? (
      <ConnectedUserChip user={row.connectedUser} />
    ) : (
      <span data-roster-placeholder className="text-muted-foreground">
        -
      </span>
    );

  const renderRolesCell = (row: OfflineRosterRow, showFallbackTag: boolean) => (
    <div className="flex flex-wrap gap-2">
      {row.roles && row.roles.length > 0 ? (
        row.roles.map(role => (
          <RoleTag key={`${row.id}-${role.id}`} roleId={role.id} roleName={role.name || 'Role'} />
        ))
      ) : showFallbackTag ? (
        <RoleTag fallbackKey={`offline-roster-${row.id}`}>{fallbackRoleLabel}</RoleTag>
      ) : (
        <span className="text-muted-foreground">-</span>
      )}
    </div>
  );

  const membershipColumns: ColumnDef<OfflineRosterRow>[] = [
    {
      id: 'user',
      header: translateText('generated.inline.0090_user_9f8a2389'),
      cell: ({ row }) => (
        <UserTableCell
          user={row.original.user}
          displayName={[row.original.firstName, row.original.lastName].filter(Boolean).join(' ')}
        />
      ),
    },
    ...(showRolesColumn
      ? [
          {
            id: 'roles',
            header: translateText('generated.inline.0091_role_c3f104d1'),
            cell: ({ row }) => renderRolesCell(row.original, true),
          } satisfies ColumnDef<OfflineRosterRow>,
        ]
      : []),
    ...(showConnectedUserColumn
      ? [
          {
            id: 'connected-user',
            header: translateText('generated.inline.0951_connected_active_user_0aaf89ce'),
            cell: ({ row }) => renderConnectedUserCell(row.original),
          } satisfies ColumnDef<OfflineRosterRow>,
        ]
      : []),
    {
      id: 'reason',
      header: translateText('generated.inline.0952_reason_why_not_signed_up_3bd4bff9'),
      cell: ({ row }) => renderReasonCell(row.original),
    },
    ...(shouldShowPartGroupColumn
      ? [
          {
            id: 'part-group',
            header: translateText('generated.inline.0953_part_group_b6252576'),
            cell: ({ row }) => (
              <ProvenanceTag
                group={row.original.partGroup}
                fallbackLabel={row.original.partGroup?.name ?? undefined}
              />
            ),
          } satisfies ColumnDef<OfflineRosterRow>,
        ]
      : []),
    ...(shouldShowBaseGroupColumn
      ? [
          {
            id: 'base-group',
            header: translateText('generated.inline.0954_base_group_6c9d0b40'),
            cell: ({ row }) => (
              <ProvenanceTag
                group={row.original.baseGroup}
                fallbackLabel={row.original.baseGroup?.name ?? undefined}
              />
            ),
          } satisfies ColumnDef<OfflineRosterRow>,
        ]
      : []),
    {
      id: 'actions',
      header: translateText('generated.inline.0093_actions_c3cd636a'),
      meta: {
        pinToEnd: true,
        headerClassName: 'text-right',
        cellClassName: 'text-right',
      },
      cell: ({ row }) => renderRowActions(row.original),
    },
  ];

  const defaultColumns: ColumnDef<OfflineRosterRow>[] = [
    {
      id: 'active-user',
      header: translateText('generated.inline.0955_active_user_7bce0daf'),
      cell: ({ row }) =>
        row.original.isActiveUser ? (
          <StatusBadge status="active" tone="success">
            <CircleCheck className="mr-1 h-4 w-4" />
            {translateText('generated.inline.0958_yes_5397e058')}
          </StatusBadge>
        ) : (
          <StatusBadge status="inactive" tone="destructive">
            <CircleX className="mr-1 h-4 w-4" />
            {translateText('generated.inline.0609_no_816c52fd')}
          </StatusBadge>
        ),
    },
    {
      accessorKey: 'firstName',
      cell: ({ row }) => <TableText>{row.original.firstName}</TableText>,
      header: translateText('generated.inline.0956_firstname_cf23ba48'),
    },
    {
      accessorKey: 'lastName',
      cell: ({ row }) => <TableText>{row.original.lastName}</TableText>,
      header: translateText('generated.inline.0957_lastname_639860fb'),
    },
    {
      id: 'connected-user',
      header: translateText('generated.inline.0951_connected_active_user_0aaf89ce'),
      cell: ({ row }) => renderConnectedUserCell(row.original),
    },
    ...(showRolesColumn
      ? [
          {
            id: 'roles',
            header: translateText('generated.inline.0689_roles_47dcc27d'),
            cell: ({ row }) => renderRolesCell(row.original, false),
          } satisfies ColumnDef<OfflineRosterRow>,
        ]
      : []),
    {
      id: 'reason',
      header: translateText('generated.inline.0952_reason_why_not_signed_up_3bd4bff9'),
      cell: ({ row }) => renderReasonCell(row.original),
    },
    ...(shouldShowPartGroupColumn
      ? [
          {
            id: 'part-group',
            header: translateText('generated.inline.0953_part_group_b6252576'),
            cell: ({ row }) => (
              <ProvenanceTag
                group={row.original.partGroup}
                fallbackLabel={row.original.partGroup?.name ?? undefined}
              />
            ),
          } satisfies ColumnDef<OfflineRosterRow>,
        ]
      : []),
    ...(shouldShowBaseGroupColumn
      ? [
          {
            id: 'base-group',
            header: translateText('generated.inline.0954_base_group_6c9d0b40'),
            cell: ({ row }) => (
              <ProvenanceTag
                group={row.original.baseGroup}
                fallbackLabel={row.original.baseGroup?.name ?? undefined}
              />
            ),
          } satisfies ColumnDef<OfflineRosterRow>,
        ]
      : []),
    {
      id: 'actions',
      header: translateText('generated.inline.0093_actions_c3cd636a'),
      meta: {
        pinToEnd: true,
        headerClassName: 'text-right',
        cellClassName: 'text-right',
      },
      cell: ({ row }) => renderRowActions(row.original),
    },
  ];

  const csvPreviewColumns: ColumnDef<DraftRosterEntry>[] = [
    {
      accessorKey: 'firstName',
      header: translateText('generated.inline.0956_firstname_cf23ba48'),
    },
    {
      accessorKey: 'lastName',
      header: translateText('generated.inline.0957_lastname_639860fb'),
    },
    {
      accessorKey: 'reasonNotSignedUp',
      header: translateText('generated.inline.0952_reason_why_not_signed_up_3bd4bff9'),
      cell: ({ row }) => <TableText>{row.original.reasonNotSignedUp || '-'}</TableText>,
    },
  ];

  const isManageSubmitting =
    manageSubmitStatus === 'submitting-single' || manageSubmitStatus === 'submitting-csv';
  const isManageSubmitSuccess =
    manageSubmitStatus === 'success-single' || manageSubmitStatus === 'success-csv';
  const isManageSubmitActive = manageSubmitStatus !== 'idle';
  const activeManageSubmitIsCsv =
    manageSubmitStatus === 'submitting-csv' ||
    manageSubmitStatus === 'success-csv' ||
    (manageSubmitStatus === 'idle' && manageTab === 'csv');
  const manageSubmittingLabel = activeManageSubmitIsCsv
    ? translateText('generated.inline.offline_roster_csv_importing_status')
    : translateText('generated.inline.offline_roster_user_adding_status');
  const manageSuccessLabel = activeManageSubmitIsCsv
    ? translateText('generated.inline.offline_roster_csv_imported_status')
    : translateText('generated.inline.offline_roster_user_added_status');
  const manageSubmitStatusLabel = isManageSubmitSuccess
    ? manageSuccessLabel
    : isManageSubmitting
      ? manageSubmittingLabel
      : null;
  const manageSubmitSteps = [
    {
      key: 'check',
      label: translateText('generated.inline.offline_roster_submit_step_check'),
      status: 'complete',
    },
    {
      key: 'save',
      label: activeManageSubmitIsCsv
        ? translateText('generated.inline.offline_roster_submit_step_sync_imported_memberships')
        : translateText('generated.inline.offline_roster_submit_step_sync_memberships'),
      status: isManageSubmitSuccess ? 'complete' : 'active',
    },
    {
      key: 'refresh',
      label: translateText('generated.inline.offline_roster_submit_step_update_events_delegates'),
      status: isManageSubmitSuccess ? 'complete' : 'waiting',
    },
  ] as const;
  const handleManageOpenChange = (open: boolean) => {
    if (!open && isManageSubmitActive) {
      return;
    }

    handleCloseManageDialog(open);
  };

  return (
    <>
      <ManagementSection
        data-roster="offline"
        title={
          <span className="flex items-center gap-2">
            <Users className="h-5 w-5" />
            {title}
            <CountBadge count={rows.length} />
          </span>
        }
        description={description}
        action={
          showManageButton ? (
            <Button
              type="button"
              data-action-id="offline-roster.manage.open"
              onClick={() => setManageOpen(true)}
            >
              <UserRoundPlus className="mr-2 h-4 w-4" />
              {manageButtonLabel}
            </Button>
          ) : null
        }
      >
        <DataTable
          ariaLabel={title}
          columns={tableVariant === 'membership' ? membershipColumns : defaultColumns}
          data={sortedRows}
          getRowId={row => row.id}
          enablePagination={false}
          emptyTitle={title}
          emptyDescription={emptyStateLabel}
        />
      </ManagementSection>

      <Dialog open={manageOpen} onOpenChange={handleManageOpenChange}>
        <ScrollableDialogContent
          presentation="fullscreen"
          className="bg-background h-dvh !max-h-none max-h-none w-screen max-w-none overflow-y-auto rounded-none border-0 p-0 shadow-none sm:max-w-none"
          showCloseButton={!isManageSubmitActive}
        >
          <div
            className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col items-center justify-center px-4 py-6 sm:py-8"
            data-slot="offline-roster-manage-centered-shell"
          >
            <div
              className="bg-card text-card-foreground w-full rounded-lg border p-5 shadow-[var(--shadow-floating)] sm:p-6"
              data-slot="offline-roster-manage-card"
            >
              <DialogHeader className="text-center sm:text-center">
                <DialogTitle>{manageDialogTitle}</DialogTitle>
                <DialogDescription>{manageDialogDescription}</DialogDescription>
              </DialogHeader>
              <Tabs
                value={manageTab}
                onValueChange={value => {
                  if (!isManageSubmitActive) {
                    setManageTab(value as 'single' | 'csv');
                  }
                }}
                className="mt-5 space-y-4"
              >
                <TabsList className="grid w-full grid-cols-2 sm:w-auto">
                  <TabsTrigger
                    data-action-id="offline-roster.manage.tab.single"
                    value="single"
                    disabled={isManageSubmitActive}
                  >
                    {translateText('generated.inline.0959_einzeluser_9d0b4724')}
                  </TabsTrigger>
                  <TabsTrigger
                    data-action-id="offline-roster.manage.tab.csv"
                    value="csv"
                    disabled={isManageSubmitActive}
                  >
                    {translateText('generated.inline.0960_csv_upload_7aa7415d')}
                  </TabsTrigger>
                </TabsList>
                <TabsContent value="single" className="space-y-4">
                  <div className="grid gap-4 md:grid-cols-2">
                    <TextField
                      id="offline-single-first-name"
                      label={translateText('generated.inline.0956_firstname_cf23ba48')}
                      value={singleDraft.firstName}
                      disabled={isManageSubmitActive}
                      onValueChange={value =>
                        setSingleDraft(current => ({ ...current, firstName: value }))
                      }
                    />
                    <TextField
                      id="offline-single-last-name"
                      label={translateText('generated.inline.0957_lastname_639860fb')}
                      value={singleDraft.lastName}
                      disabled={isManageSubmitActive}
                      onValueChange={value =>
                        setSingleDraft(current => ({ ...current, lastName: value }))
                      }
                    />
                  </div>
                  <TextField
                    id="offline-single-reason"
                    label={translateText('generated.inline.0952_reason_why_not_signed_up_3bd4bff9')}
                    value={singleDraft.reasonNotSignedUp}
                    disabled={isManageSubmitActive}
                    onValueChange={value =>
                      setSingleDraft(current => ({
                        ...current,
                        reasonNotSignedUp: value,
                      }))
                    }
                    multiline
                    rows={4}
                  />
                </TabsContent>
                <TabsContent value="csv" className="space-y-4">
                  <div
                    className={cn(
                      'border-muted-foreground/30 rounded-xl border border-dashed p-6 text-center transition-colors',
                      isDraggingCsv && 'border-primary bg-primary/5',
                      isManageSubmitActive && 'pointer-events-none opacity-60'
                    )}
                    aria-disabled={isManageSubmitActive}
                    onDragEnter={event => {
                      event.preventDefault();
                      if (!isManageSubmitActive) {
                        setIsDraggingCsv(true);
                      }
                    }}
                    onDragOver={event => event.preventDefault()}
                    onDragLeave={event => {
                      event.preventDefault();
                      setIsDraggingCsv(false);
                    }}
                    onDrop={event => {
                      if (isManageSubmitActive) {
                        event.preventDefault();
                        return;
                      }

                      void handleCsvDrop(event);
                    }}
                  >
                    <Upload className="text-muted-foreground mx-auto mb-3 h-8 w-8" />
                    <p className="font-medium">
                      {translateText('generated.inline.0961_upload_csv_0b77a04d')}
                    </p>
                    <p className="text-muted-foreground text-sm">
                      {translateText(
                        'generated.inline.0962_drag_and_drop_a_csv_with_the_columns_firstnam_8d747f0d'
                      )}
                    </p>
                    <Button
                      type="button"
                      data-action-id="offline-roster.manage.csv.choose"
                      variant="outline"
                      className="mt-4"
                      disabled={isManageSubmitActive}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      {translateText('generated.inline.0963_choose_file_eb7eb7a8')}
                    </Button>
                    <FileInputField
                      id={fileInputId}
                      ref={fileInputRef}
                      accept=".csv,text/csv"
                      disabled={isManageSubmitActive}
                      fieldClassName="hidden"
                      className="hidden"
                      onChange={event => {
                        const file = event.target.files?.[0];
                        if (file && !isManageSubmitActive) {
                          void readCsvFile(file);
                        }
                      }}
                    />
                  </div>

                  {(csvFeedback.duplicates > 0 || csvFeedback.missingNames > 0) && (
                    <div className="text-muted-foreground flex flex-wrap gap-3 text-sm">
                      {csvFeedback.duplicates > 0 ? (
                        <span>
                          {csvFeedback.duplicates}
                          {translateText(
                            'generated.inline.0964_duplicate_rows_were_skipped_3d5f6530'
                          )}
                        </span>
                      ) : null}
                      {csvFeedback.missingNames > 0 ? (
                        <span>
                          {csvFeedback.missingNames}
                          {translateText(
                            'generated.inline.0965_rows_without_first_and_last_name_were_skipped_2fc1a545'
                          )}
                        </span>
                      ) : null}
                    </div>
                  )}

                  {csvPreviewRows.length > 0 ? (
                    <FormFieldShell label={translateText('generated.inline.0520_preview_f1fbb2b4')}>
                      {() => (
                        <ScrollArea
                          className="h-[min(40vh,24rem)] rounded-xl border"
                          data-slot="offline-roster-csv-preview"
                        >
                          <DataTable
                            columns={csvPreviewColumns}
                            data={csvPreviewRows}
                            getRowId={(row, index) => `${row.firstName}-${row.lastName}-${index}`}
                            enablePagination={false}
                            className="space-y-0"
                          />
                        </ScrollArea>
                      )}
                    </FormFieldShell>
                  ) : null}
                </TabsContent>
              </Tabs>

              <AnimatePresence mode="wait" initial={false}>
                {isManageSubmitActive && manageSubmitStatusLabel ? (
                  <motion.div
                    key={manageSubmitStatus}
                    role="status"
                    aria-live="polite"
                    className={cn(
                      'mt-5 space-y-3',
                      isManageSubmitSuccess && 'civic-success-settle'
                    )}
                    initial={reducedMotion ? false : { opacity: 0, y: 8, scale: 0.99 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={reducedMotion ? undefined : { opacity: 0, y: -4, scale: 0.99 }}
                    transition={{ duration: reducedMotion ? 0 : 0.18, ease: [0.16, 1, 0.3, 1] }}
                  >
                    <p className="text-muted-foreground text-center text-sm font-medium">
                      {manageSubmitStatusLabel}
                    </p>
                    <div
                      className="grid w-full gap-2 sm:grid-cols-3"
                      data-slot="offline-roster-manage-submit-steps"
                      aria-label={translateText(
                        'generated.inline.offline_roster_submit_steps_label'
                      )}
                    >
                      {manageSubmitSteps.map((step, index) => {
                        const isComplete = step.status === 'complete';
                        const isActive = step.status === 'active';

                        return (
                          <div
                            key={step.key}
                            className={cn(
                              'border-border/70 bg-card/90 relative overflow-hidden rounded-2xl border px-3 py-3 shadow-[var(--shadow-panel)]',
                              isActive && 'border-foreground/20',
                              isComplete && 'border-success/40'
                            )}
                          >
                            <div className="flex items-center gap-3">
                              <motion.span
                                className={cn(
                                  'flex h-8 w-8 shrink-0 items-center justify-center rounded-md border text-xs font-semibold',
                                  isComplete
                                    ? 'border-success/40 bg-success/10 text-success'
                                    : 'border-border bg-muted text-muted-foreground'
                                )}
                                animate={
                                  isActive && !reducedMotion
                                    ? { scale: [1, 1.05, 1], y: [0, -1, 0] }
                                    : undefined
                                }
                                transition={
                                  isActive && !reducedMotion
                                    ? { duration: 1.15, repeat: Infinity, ease: 'easeInOut' }
                                    : undefined
                                }
                              >
                                {isComplete ? (
                                  <Check className="h-4 w-4" />
                                ) : isActive ? (
                                  <span className="bg-primary h-2.5 w-2.5 rounded-full" />
                                ) : (
                                  index + 1
                                )}
                              </motion.span>

                              <div className="min-w-0 text-left">
                                <p className="truncate text-sm font-medium">{step.label}</p>
                                <p className="text-muted-foreground text-xs">
                                  {isComplete
                                    ? translateText(
                                        'generated.inline.offline_roster_submit_step_complete'
                                      )
                                    : isActive
                                      ? translateText(
                                          'generated.inline.offline_roster_submit_step_running'
                                        )
                                      : translateText(
                                          'generated.inline.offline_roster_submit_step_waiting'
                                        )}
                                </p>
                              </div>
                            </div>

                            {isActive ? (
                              <div className="bg-muted mt-3 h-1 overflow-hidden rounded-full">
                                <motion.div
                                  className="bg-primary h-full rounded-full"
                                  initial={reducedMotion ? false : { width: '18%' }}
                                  animate={
                                    reducedMotion
                                      ? { width: '52%' }
                                      : { width: ['18%', '68%', '38%'] }
                                  }
                                  transition={
                                    reducedMotion
                                      ? { duration: 0 }
                                      : { duration: 1.4, repeat: Infinity, ease: 'easeInOut' }
                                  }
                                />
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  </motion.div>
                ) : null}
              </AnimatePresence>

              <DialogFooter className="mt-5 sm:items-center">
                <Button
                  type="button"
                  data-action-id="offline-roster.manage.cancel"
                  variant="outline"
                  disabled={isManageSubmitActive}
                  onClick={() => handleCloseManageDialog(false)}
                >
                  {translateText('generated.inline.0331_abbrechen_07af7cb3')}
                </Button>
                <Button
                  type="button"
                  data-action-id="offline-roster.manage.submit"
                  loading={isManageSubmitting}
                  successState={isManageSubmitSuccess}
                  disabled={
                    isManageSubmitActive ||
                    isSubmitting ||
                    (manageTab === 'single'
                      ? !singleDraft.firstName.trim() || !singleDraft.lastName.trim()
                      : csvPreviewRows.length === 0)
                  }
                  onClick={() =>
                    manageTab === 'csv' ? void handleImportCsv() : void handleCreateSingle()
                  }
                >
                  {translateText('generated.inline.0966_hinzufuegen_38099f83')}
                </Button>
              </DialogFooter>
            </div>
          </div>
        </ScrollableDialogContent>
      </Dialog>

      <Dialog
        open={connectRow != null}
        onOpenChange={open => {
          if (!open) {
            setConnectRow(null);
            setSelectedConnectedUser(null);
          }
        }}
      >
        <ManagementDialogContent className="max-w-2xl">
          <ManagementDialogHeader>
            <DialogTitle>
              {translateText('generated.inline.0967_connect_active_user_3b32e5de')}
            </DialogTitle>
            <DialogDescription>
              {translateText(
                'generated.inline.0968_search_for_an_active_platform_user_who_should_4ddfcc2a'
              )}
            </DialogDescription>
          </ManagementDialogHeader>
          <ManagementDialogBody>
            <FormFieldShell label={translateText('generated.inline.0955_active_user_7bce0daf')}>
              {() => (
                <TypeaheadSearch
                  items={connectItems}
                  value={selectedConnectedUser?.id}
                  onChange={item => setSelectedConnectedUser(item)}
                  placeholder={translateText('generated.inline.0969_search_active_users_87482496')}
                />
              )}
            </FormFieldShell>
          </ManagementDialogBody>
          <ManagementDialogFooter>
            <Button
              type="button"
              data-action-id="offline-roster.connection.cancel"
              variant="outline"
              onClick={() => {
                setConnectRow(null);
                setSelectedConnectedUser(null);
              }}
            >
              {translateText('generated.inline.0065_cancel_77dfd213')}
            </Button>
            <Button
              type="button"
              data-action-id="offline-roster.connection.submit"
              disabled={!selectedConnectedUser || isSubmitting}
              onClick={() => void handleConnect()}
            >
              {translateText('generated.inline.0970_verknuepfen_c7a633a7')}
            </Button>
          </ManagementDialogFooter>
        </ManagementDialogContent>
      </Dialog>

      <Dialog
        open={editRow != null}
        onOpenChange={open => {
          if (!open) {
            setEditRow(null);
          }
        }}
      >
        <ManagementDialogContent className="max-w-2xl">
          <ManagementDialogHeader>
            <DialogTitle>
              {translateText('generated.inline.0971_edit_offline_user_be53ee65')}
            </DialogTitle>
            <DialogDescription>
              {translateText(
                'generated.inline.0972_adjust_the_roster_entry_details_for_this_offl_7fe298c6'
              )}
            </DialogDescription>
          </ManagementDialogHeader>
          <ManagementDialogBody>
            <div className="grid gap-4 md:grid-cols-2">
              <TextField
                id="offline-edit-first-name"
                label={translateText('generated.inline.0956_firstname_cf23ba48')}
                value={editDraft.firstName}
                onValueChange={value => setEditDraft(current => ({ ...current, firstName: value }))}
              />
              <TextField
                id="offline-edit-last-name"
                label={translateText('generated.inline.0957_lastname_639860fb')}
                value={editDraft.lastName}
                onValueChange={value => setEditDraft(current => ({ ...current, lastName: value }))}
              />
            </div>
            <TextField
              id="offline-edit-reason"
              label={translateText('generated.inline.0952_reason_why_not_signed_up_3bd4bff9')}
              rows={4}
              value={editDraft.reasonNotSignedUp}
              onValueChange={value =>
                setEditDraft(current => ({ ...current, reasonNotSignedUp: value }))
              }
              multiline
            />
          </ManagementDialogBody>
          <ManagementDialogFooter>
            <Button
              type="button"
              data-action-id="offline-roster.edit.cancel"
              variant="outline"
              onClick={() => setEditRow(null)}
            >
              {translateText('generated.inline.0065_cancel_77dfd213')}
            </Button>
            <Button
              type="button"
              data-action-id="offline-roster.edit.submit"
              disabled={isSubmitting}
              onClick={() => void handleSaveEdit()}
            >
              {translateText('generated.inline.0269_save_efc007a3')}
            </Button>
          </ManagementDialogFooter>
        </ManagementDialogContent>
      </Dialog>
    </>
  );
}
