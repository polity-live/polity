import { Link } from '@tanstack/react-router';
import { Calendar } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { Avatar, AvatarFallback, AvatarImage } from '@/features/shared/ui/ui/avatar';
import { Button } from '@/features/shared/ui/ui/button';
import { DataTable, EntityCell, type ColumnDef } from '@/features/shared/ui/data-table';
import { TableText } from '@/features/shared/ui/data-table/TableText';
import { ManagementSection } from '@/features/shared/ui/form';
import { CountBadge } from '@/features/shared/ui/status';
import { eventCohostInvitationPreviewsFn } from '@/server/event-cohost-invitation-previews';
import { useAuth } from '@/providers/auth-provider';
import { useEventCohostActions } from '@/zero/events/useEventCohostActions';
import { useGroupEventCohostsForManagement } from '@/zero/events/useEventCohostState';

type Previews = Awaited<ReturnType<typeof eventCohostInvitationPreviewsFn>>;
interface PreviewResult {
  key: string;
  entries: Previews;
}
interface CohostRow {
  id: string;
  eventId: string;
  status: 'pending' | 'accepted';
  preview?: Previews[number];
}

export function GroupEventCohostManagement({ groupId }: { groupId: string }) {
  const { t, language } = useTranslation();
  const { session, loading: authLoading } = useAuth();
  const { cohosts, isLoading } = useGroupEventCohostsForManagement(groupId);
  const { respond, remove } = useEventCohostActions();
  const [previewResult, setPreviewResult] = useState<PreviewResult>();
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const accessToken = session?.access_token;
  const invitationKey = cohosts
    ?.map(cohost => cohost.id)
    .sort()
    .join(',');
  const previewKey = JSON.stringify([groupId, session?.user.id, invitationKey, attempt]);

  useEffect(() => {
    if (!invitationKey || !accessToken || authLoading) return;
    let active = true;
    void eventCohostInvitationPreviewsFn({
      data: { groupId },
      headers: { Authorization: `Bearer ${accessToken}` },
    }).then(
      entries => {
        if (active) setPreviewResult({ key: previewKey, entries });
      },
      () => {
        if (active) setPreviewResult({ key: previewKey, entries: [] });
      }
    );
    return () => {
      active = false;
    };
  }, [accessToken, authLoading, groupId, invitationKey, previewKey]);

  const previews =
    accessToken && !authLoading && previewResult?.key === previewKey
      ? previewResult.entries
      : undefined;
  const { pending, accepted } = useMemo(() => {
    const previewsById = new Map(previews?.map(preview => [preview.id, preview]));
    const pending: CohostRow[] = [];
    const accepted: CohostRow[] = [];
    for (const { id, event_id, status } of cohosts ?? []) {
      (status === 'pending' ? pending : accepted).push({
        id,
        eventId: event_id,
        status,
        preview: previewsById.get(id),
      });
    }
    return { pending, accepted };
  }, [cohosts, previews]);
  const loadError =
    !!invitationKey &&
    !authLoading &&
    (!accessToken ||
      (previews !== undefined && [...pending, ...accepted].some(cohost => !cohost.preview)));
  const dateFormat = useMemo(
    () => new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }),
    [language]
  );

  async function save(id: string, decision: 'accept' | 'decline' | 'remove') {
    setSaving(true);
    try {
      if (decision === 'remove') await remove(id, 'accepted');
      else await respond(id, decision);
    } finally {
      setSaving(false);
    }
  }

  const columns: ColumnDef<CohostRow>[] = [
    {
      id: 'event',
      header: t('common.entities.event'),
      cell: ({
        row: {
          original: { eventId, preview },
        },
      }) =>
        preview ? (
          <Link
            to="/event/$id"
            params={{ id: eventId }}
            className="group block rounded-md"
            data-action-id="groups.cohosts.open.event"
          >
            <EntityCell
              title={
                <span className="group-hover:underline group-focus-visible:underline">
                  {preview.title || t('features.events.editPage.untitled')}
                </span>
              }
              leading={
                <Avatar aria-hidden="true">
                  <AvatarImage
                    src={preview.imageUrl ?? undefined}
                    alt=""
                    className="object-cover"
                  />
                  <AvatarFallback>
                    <Calendar className="text-muted-foreground size-4" />
                  </AvatarFallback>
                </Avatar>
              }
            />
          </Link>
        ) : (
          <TableText className="text-muted-foreground" role={loadError ? undefined : 'status'}>
            {t(
              loadError
                ? 'features.events.cohosts.previewUnavailable'
                : 'features.events.cohosts.previewLoading'
            )}
          </TableText>
        ),
    },
    {
      id: 'primaryGroup',
      header: t('features.events.cohosts.primaryGroup'),
      cell: ({ row }) => <TableText>{row.original.preview?.primaryGroupName || '—'}</TableText>,
    },
    {
      id: 'start',
      header: t('features.events.cohosts.startColumn'),
      cell: ({ row }) => {
        const startDate = row.original.preview?.startDate;
        return <TableText>{startDate == null ? '—' : dateFormat.format(startDate)}</TableText>;
      },
    },
    {
      id: 'actions',
      header: t('components.membershipTables.actions'),
      cell: ({
        row: {
          original: { id, status, preview },
        },
      }) => {
        if (!preview) return null;

        return (
          <div className="flex flex-wrap justify-end gap-2">
            {status === 'pending' ? (
              <>
                <Button
                  type="button"
                  data-action-id="groups.cohosts.accept.invitation"
                  size="sm"
                  disabled={saving}
                  onClick={() => save(id, 'accept')}
                >
                  {t('features.events.cohosts.accept')}
                </Button>
                <Button
                  type="button"
                  data-action-id="groups.cohosts.decline.invitation"
                  size="sm"
                  variant="outline"
                  disabled={saving}
                  onClick={() => save(id, 'decline')}
                >
                  {t('features.events.cohosts.decline')}
                </Button>
              </>
            ) : (
              <Button
                type="button"
                data-action-id="groups.cohosts.end.hosting"
                size="sm"
                variant="outline"
                disabled={saving}
                onClick={() => save(id, 'remove')}
              >
                {t('features.events.cohosts.remove')}
              </Button>
            )}
          </div>
        );
      },
    },
  ];
  const tables = [
    {
      title: t('features.events.cohosts.coHostedTable'),
      emptyTitle: t('features.events.cohosts.coHostedEmpty'),
      data: accepted,
    },
    {
      title: t('features.events.cohosts.invitationsTable'),
      emptyTitle: t('features.events.cohosts.invitationsEmpty'),
      data: pending,
    },
  ];

  return (
    <div className="space-y-6">
      {loadError && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert">{t('features.events.cohosts.loadError')}</p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-action-id="groups.cohosts.retry.invitation-details"
            onClick={() => setAttempt(value => value + 1)}
          >
            {t('features.events.cohosts.retry')}
          </Button>
        </div>
      )}
      {tables.map(({ title, emptyTitle, data }) => (
        <ManagementSection
          key={title}
          aria-label={title}
          title={
            <span className="flex items-center gap-2">
              {title}
              <CountBadge count={data.length} />
            </span>
          }
        >
          <DataTable
            data={data}
            columns={columns}
            getRowId={row => row.id}
            isLoading={isLoading}
            emptyTitle={emptyTitle}
            enablePagination={false}
            tableClassName="[&_th:last-child]:text-right [&_td:last-child]:text-right"
          />
        </ManagementSection>
      ))}
    </div>
  );
}
