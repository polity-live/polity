export type AgendaDisplayType = 'election' | 'vote' | 'speech' | 'discussion' | 'accreditation';

export function getAgendaLeadRoleKey(type?: string | null) {
  return type === 'discussion'
    ? 'features.events.agenda.leadRoleModerator'
    : 'features.events.agenda.leadRolePresenter';
}

interface AgendaPersonProfile {
  first_name?: string | null;
  last_name?: string | null;
  handle?: string | null;
  avatar?: string | null;
}

export interface AgendaCardPerson {
  name: string;
  avatar?: string;
  roleKey?: ReturnType<typeof getAgendaLeadRoleKey>;
}

export function getAgendaCardPerson(
  item: {
    type?: string | null;
    lead_user?: AgendaPersonProfile | null;
    creator?: AgendaPersonProfile | null;
  },
  fallbackName: string
): AgendaCardPerson | undefined {
  const profile = item.lead_user ?? item.creator;
  if (!profile) return undefined;

  const profileName = [profile.first_name?.trim(), profile.last_name?.trim()]
    .filter(Boolean)
    .join(' ');
  const handle = profile.handle?.trim();
  const username = handle ? `@${handle}` : '';
  return {
    name: (item.lead_user ? profileName || username : username || profileName) || fallbackName,
    avatar: profile.avatar ?? undefined,
    roleKey: item.lead_user ? getAgendaLeadRoleKey(item.type) : undefined,
  };
}

function normalizeVotingPhase(value?: string | null) {
  if (value === 'pending') return 'pending';
  if (value === 'final') return 'final';
  if (value === 'closed' || value === 'completed') return 'closed';
  if (value === 'indicative' || value === 'indication') return 'indication';
  return null;
}

export function getEffectiveVotingPhase(
  status?: string | null,
  fallback?: string | null
): string | null {
  const resolvedStatus = normalizeVotingPhase(status);
  const resolvedFallback = normalizeVotingPhase(fallback);

  if (resolvedStatus === 'closed' || resolvedFallback === 'closed') return 'closed';
  if (resolvedStatus === 'final' || resolvedFallback === 'final') return 'final';
  if (resolvedStatus === 'pending' || resolvedFallback === 'pending') return 'pending';

  return 'indication';
}

export function getEffectiveCRVotingPhase(
  item?: {
    status?: string | null;
    vote?: { status?: string | null } | null;
  } | null
): string | null {
  if (!item) return null;

  return (
    normalizeVotingPhase(item.vote?.status) ?? normalizeVotingPhase(item.status) ?? 'indication'
  );
}

export function resolveAttendanceMode(
  event?: {
    attendance_mode?: string | null;
    location_type?: string | null;
  } | null
) {
  if (event?.attendance_mode === 'online' || event?.attendance_mode === 'hybrid') {
    return event.attendance_mode;
  }

  return event?.location_type === 'online' ? 'online' : 'offline';
}

export function normalizeSearchToken(value: string | null | undefined): string {
  if (!value) return '';
  return value.toLowerCase().replace(/[\s_-]+/g, '');
}

export function getAgendaDisplayType(type?: string | null): AgendaDisplayType {
  if (type === 'amendment' || type === 'implementation_review' || type === 'support_confirmation') {
    return 'vote';
  }

  if (
    type === 'election' ||
    type === 'vote' ||
    type === 'speech' ||
    type === 'discussion' ||
    type === 'accreditation'
  ) {
    return type;
  }

  return 'discussion';
}
