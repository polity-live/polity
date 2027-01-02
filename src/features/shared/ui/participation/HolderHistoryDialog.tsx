'use client';

import { format, formatDistanceStrict, formatDistanceToNow } from 'date-fns';
import { de, enUS } from 'date-fns/locale';
import { Award, Calendar, Clock, History, TrendingUp, User, UserCheck, UserX } from 'lucide-react';
import type { ReactNode } from 'react';

import { translate as translateText } from '@/features/shared/hooks/use-translation';
import {
  ManagementDialogBody,
  ManagementDialogContent,
  ManagementDialogHeader,
} from '@/features/shared/ui/dialog/ManagementDialog';
import { BadgeControl } from '@/features/shared/ui/status/StatusBadges';
import { Avatar, AvatarFallback, AvatarImage } from '@/features/shared/ui/ui/avatar';
import { Card, CardContent } from '@/features/shared/ui/ui/card';
import { Dialog, DialogDescription, DialogTitle } from '@/features/shared/ui/ui/dialog';
import { useLanguageStore } from '@/features/shared/global-state/language.store';

function currentDateLocale() {
  return useLanguageStore.getState().language === 'de' ? de : enUS;
}

export interface HolderHistoryUserLike {
  id?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  handle?: string | null;
  avatar?: string | null;
}

export interface HolderHistoryEntryLike {
  id: string;
  user?: HolderHistoryUserLike | null;
  reason?: string | null;
  start_date?: number | null;
  end_date?: number | null;
}

export interface HolderHistoryMembershipRoleLike {
  id: string;
  assigned_at?: number | null;
  group_membership?: {
    created_at?: number | null;
    user?: HolderHistoryUserLike | null;
  } | null;
}

export interface HolderHistoryRoleLike {
  id?: string | null;
  title?: string | null;
  name?: string | null;
  holder_history?: readonly HolderHistoryEntryLike[] | null;
  group_membership_roles?: readonly HolderHistoryMembershipRoleLike[] | null;
}

interface PresentHolderRow {
  key: string;
  user: HolderHistoryUserLike;
  source: 'history' | 'membership';
  reason: string | null;
  startDate: number | null;
}

interface PastHolderPeriod {
  key: string;
  startDate: number | null;
  endDate: number;
  entries: {
    id: string;
    user: HolderHistoryUserLike | null | undefined;
    reason: string | null;
  }[];
}

export interface HolderHistoryDialogLabels {
  titlePrefix?: ReactNode;
  description?: ReactNode;
  present?: ReactNode;
  membershipRole?: ReactNode;
  pastPeriods?: ReactNode;
  holders?: ReactNode;
  since?: ReactNode;
  empty?: ReactNode;
}

export interface HolderHistoryDialogProps<TRole extends HolderHistoryRoleLike> {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  role: TRole;
  labels?: HolderHistoryDialogLabels;
}

export function HolderHistoryDialog<TRole extends HolderHistoryRoleLike>({
  open,
  onOpenChange,
  role,
  labels,
}: HolderHistoryDialogProps<TRole>) {
  const roleTitle = role.title ?? role.name ?? '';
  const historyEntries = [...(role.holder_history ?? [])].sort(
    (a, b) => (b.start_date ?? 0) - (a.start_date ?? 0)
  );
  const presentHolders = buildPresentHolders(role, historyEntries);
  const pastPeriods = buildPastPeriods(historyEntries);
  const resolvedLabels = {
    titlePrefix:
      labels?.titlePrefix ?? translateText('generated.inline.1058_role_history_c082afdb'),
    description:
      labels?.description ??
      translateText('generated.inline.1059_current_holders_appear_as_present_while_past__b5cc6629'),
    present: labels?.present ?? translateText('generated.inline.1060_present_4e9f7a31'),
    membershipRole:
      labels?.membershipRole ?? translateText('generated.inline.1061_membership_role_8da20220'),
    pastPeriods:
      labels?.pastPeriods ?? translateText('generated.inline.1063_past_periods_02966b6c'),
    holders: labels?.holders ?? translateText('generated.inline.0134_holders_6f9351dc'),
    since: labels?.since ?? translateText('generated.inline.1062_since_22a4ed66'),
    empty:
      labels?.empty ??
      translateText('generated.inline.1064_no_current_or_past_holders_were_found_for_thi_68816dc1'),
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <ManagementDialogContent className="max-w-2xl">
        <ManagementDialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <History className="h-5 w-5" />
            {resolvedLabels.titlePrefix}
            {roleTitle}
          </DialogTitle>
          <DialogDescription>{resolvedLabels.description}</DialogDescription>
        </ManagementDialogHeader>
        <ManagementDialogBody className="space-y-6">
          {presentHolders.length > 0 ? (
            <div className="space-y-3">
              <h4 className="text-muted-foreground text-sm font-semibold tracking-wide uppercase">
                {resolvedLabels.present}
              </h4>
              <div className="grid gap-3 md:grid-cols-2">
                {presentHolders.map(entry => (
                  <PresentHolderCard
                    key={entry.key}
                    entry={entry}
                    labels={{
                      present: resolvedLabels.present,
                      membershipRole: resolvedLabels.membershipRole,
                      since: resolvedLabels.since,
                    }}
                  />
                ))}
              </div>
            </div>
          ) : null}

          {pastPeriods.length > 0 ? (
            <div className="space-y-3">
              <h4 className="text-muted-foreground text-sm font-semibold tracking-wide uppercase">
                {resolvedLabels.pastPeriods}
              </h4>
              <div className="space-y-4">
                {pastPeriods.map(period => (
                  <Card key={period.key}>
                    <CardContent className="pt-4">
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-2 text-sm font-semibold">
                            <Calendar className="h-4 w-4" />
                            <span>{formatDateRange(period.startDate, period.endDate)}</span>
                          </div>
                          <div className="text-muted-foreground flex items-center gap-2 text-sm">
                            <Clock className="h-3.5 w-3.5" />
                            <span>{formatPeriodDuration(period.startDate, period.endDate)}</span>
                            <BadgeControl variant="outline">
                              {period.entries.length}
                              {resolvedLabels.holders}
                            </BadgeControl>
                          </div>
                        </div>

                        <div className="space-y-3">
                          {period.entries.map(entry => (
                            <PastHolderRow key={entry.id} entry={entry} />
                          ))}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          ) : null}

          {presentHolders.length === 0 && pastPeriods.length === 0 ? (
            <div className="py-12 text-center">
              <History className="text-muted-foreground/50 mx-auto h-12 w-12" />
              <p className="text-muted-foreground mt-4">{resolvedLabels.empty}</p>
            </div>
          ) : null}
        </ManagementDialogBody>
      </ManagementDialogContent>
    </Dialog>
  );
}

function PresentHolderCard({
  entry,
  labels,
}: {
  entry: PresentHolderRow;
  labels: {
    present: ReactNode;
    membershipRole: ReactNode;
    since: ReactNode;
  };
}) {
  const displayName = getUserDisplayName(entry.user);

  return (
    <Card className="border-primary/20 bg-primary/5 border-2">
      <CardContent className="pt-4">
        <div className="flex items-start gap-4">
          <Avatar className="ring-primary/70 h-12 w-12 ring-2">
            <AvatarImage src={entry.user.avatar ?? undefined} />
            <AvatarFallback>{getUserInitials(entry.user)}</AvatarFallback>
          </Avatar>
          <div className="flex-1 space-y-2">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{displayName}</span>
                <BadgeControl className="bg-primary">{labels.present}</BadgeControl>
                {entry.source === 'membership' ? (
                  <BadgeControl
                    variant="outline"
                    className="border-[var(--badge-info-border)] bg-[var(--badge-info-bg)] text-[var(--badge-info-fg)]"
                  >
                    {labels.membershipRole}
                  </BadgeControl>
                ) : entry.reason ? (
                  <ReasonBadge reason={entry.reason} />
                ) : null}
              </div>
              {entry.user.handle ? (
                <div className="text-muted-foreground text-sm">@{entry.user.handle}</div>
              ) : null}
            </div>

            <div className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-sm">
              <div className="flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5" />
                <span>
                  {labels.since}{' '}
                  {entry.startDate
                    ? format(new Date(entry.startDate), 'MMM d, yyyy', {
                        locale: currentDateLocale(),
                      })
                    : translateText('common.holderHistory.notAvailable')}
                </span>
              </div>
              {entry.startDate ? (
                <div className="flex items-center gap-1.5">
                  <TrendingUp className="h-3.5 w-3.5" />
                  <span>
                    {formatDistanceToNow(new Date(entry.startDate), {
                      addSuffix: false,
                      locale: currentDateLocale(),
                    })}
                  </span>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function PastHolderRow({
  entry,
}: {
  entry: {
    id: string;
    user: HolderHistoryUserLike | null | undefined;
    reason: string | null;
  };
}) {
  return (
    <div className="border-border/60 flex items-start gap-3 rounded-xl border p-3">
      <Avatar className="h-10 w-10">
        <AvatarImage src={entry.user?.avatar ?? undefined} />
        <AvatarFallback>{getUserInitials(entry.user)}</AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{getUserDisplayName(entry.user)}</span>
          {entry.reason ? <ReasonBadge reason={entry.reason} /> : null}
        </div>
        {entry.user?.handle ? (
          <div className="text-muted-foreground text-sm">@{entry.user.handle}</div>
        ) : null}
      </div>
    </div>
  );
}

function ReasonBadge({ reason }: { reason: string }) {
  return (
    <BadgeControl variant="outline" className={getReasonColor(reason)}>
      <span className="mr-1">{getReasonIcon(reason)}</span>
      {getReasonLabel(reason)}
    </BadgeControl>
  );
}

function getReasonIcon(reason: string) {
  switch (reason) {
    case 'elected':
      return <Award className="h-4 w-4" />;
    case 'appointed':
      return <UserCheck className="h-4 w-4" />;
    case 'resigned':
    case 'removed':
      return <UserX className="h-4 w-4" />;
    case 'term_ended':
      return <Clock className="h-4 w-4" />;
    default:
      return <User className="h-4 w-4" />;
  }
}

function getReasonLabel(reason: string) {
  switch (reason) {
    case 'elected':
      return translateText('common.holderHistory.reasons.elected');
    case 'appointed':
      return translateText('common.holderHistory.reasons.appointed');
    case 'resigned':
      return translateText('common.holderHistory.reasons.resigned');
    case 'removed':
      return translateText('common.holderHistory.reasons.removed');
    case 'term_ended':
      return translateText('common.holderHistory.reasons.termEnded');
    default:
      return reason;
  }
}

function getReasonColor(reason: string) {
  switch (reason) {
    case 'elected':
      return 'bg-[var(--badge-info-bg)] text-[var(--badge-info-fg)] border-[var(--badge-info-border)]';
    case 'appointed':
      return 'bg-[var(--badge-success-bg)] text-[var(--badge-success-fg)] border-[var(--badge-success-border)]';
    case 'resigned':
      return 'bg-[var(--badge-warning-bg)] text-[var(--badge-warning-fg)] border-[var(--badge-warning-border)]';
    case 'removed':
      return 'bg-[var(--badge-danger-bg)] text-[var(--badge-danger-fg)] border-[var(--badge-danger-border)]';
    case 'term_ended':
      return 'bg-[var(--badge-neutral-bg)] text-[var(--badge-neutral-fg)] border-[var(--badge-neutral-border)]';
    default:
      return 'bg-[var(--badge-neutral-bg)] text-[var(--badge-neutral-fg)] border-[var(--badge-neutral-border)]';
  }
}

function buildPresentHolders(
  role: HolderHistoryRoleLike,
  historyEntries: HolderHistoryEntryLike[]
) {
  const presentRows: PresentHolderRow[] = [];
  const seenUserIds = new Set<string>();

  for (const entry of historyEntries) {
    if (entry.end_date || !entry.user?.id) {
      continue;
    }

    presentRows.push({
      key: `history-${entry.id}`,
      user: entry.user,
      source: 'history',
      reason: entry.reason ?? null,
      startDate: entry.start_date ?? null,
    });
    seenUserIds.add(entry.user.id);
  }

  for (const membershipRole of role.group_membership_roles ?? []) {
    const membership = membershipRole.group_membership;
    const user = membership?.user;

    if (!user?.id || seenUserIds.has(user.id)) {
      continue;
    }

    presentRows.push({
      key: `membership-${membershipRole.id}`,
      user,
      source: 'membership',
      reason: null,
      startDate: membershipRole.assigned_at ?? membership?.created_at ?? null,
    });
    seenUserIds.add(user.id);
  }

  return presentRows;
}

function buildPastPeriods(historyEntries: HolderHistoryEntryLike[]) {
  const periods = new Map<string, PastHolderPeriod>();

  for (const entry of historyEntries) {
    if (!entry.end_date) {
      continue;
    }

    const key = `${entry.start_date ?? 'unknown'}-${entry.end_date}`;
    const existingPeriod = periods.get(key);

    if (existingPeriod) {
      existingPeriod.entries.push({
        id: entry.id,
        user: entry.user,
        reason: entry.reason ?? null,
      });
      continue;
    }

    periods.set(key, {
      key,
      startDate: entry.start_date ?? null,
      endDate: entry.end_date,
      entries: [
        {
          id: entry.id,
          user: entry.user,
          reason: entry.reason ?? null,
        },
      ],
    });
  }

  return [...periods.values()]
    .map(period => ({
      ...period,
      entries: [...period.entries].sort((left, right) =>
        getUserDisplayName(left.user).localeCompare(getUserDisplayName(right.user), undefined, {
          sensitivity: 'base',
        })
      ),
    }))
    .sort((left, right) => right.endDate - left.endDate);
}

function formatDateRange(startDate: number | null, endDate: number) {
  const formattedStartDate = startDate
    ? format(new Date(startDate), 'MMM d, yyyy', { locale: currentDateLocale() })
    : translateText('common.holderHistory.unknownStart');
  const formattedEndDate = format(new Date(endDate), 'MMM d, yyyy', {
    locale: currentDateLocale(),
  });

  return `${formattedStartDate} -> ${formattedEndDate}`;
}

function formatPeriodDuration(startDate: number | null, endDate: number) {
  if (!startDate) {
    return translateText('common.holderHistory.durationUnavailable');
  }

  return formatDistanceStrict(new Date(startDate), new Date(endDate), {
    locale: currentDateLocale(),
  });
}

function getUserDisplayName(user: HolderHistoryUserLike | null | undefined) {
  return (
    [user?.first_name, user?.last_name].filter(Boolean).join(' ') ||
    user?.handle ||
    translateText('common.unknownUser')
  );
}

function getUserInitials(user: HolderHistoryUserLike | null | undefined) {
  const displayName = getUserDisplayName(user);
  return (
    displayName
      .split(' ')
      .map(part => part[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'U'
  );
}
