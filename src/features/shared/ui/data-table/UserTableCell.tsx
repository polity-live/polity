import { Link } from '@tanstack/react-router';
import { Avatar, AvatarFallback, AvatarImage } from '@/features/shared/ui/ui/avatar';
import type { ParticipationUserLike } from '@/features/shared/types/participation';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { EntityCell } from './DataTableParts';

export interface UserTableCellProps {
  user?: ParticipationUserLike | null;
  displayName?: string | null;
  secondaryLabel?: string | null;
  fallbackLabel?: string;
}

function getDisplayName(user?: ParticipationUserLike | null, displayName?: string | null) {
  const trimmedDisplayName = displayName?.trim();
  if (trimmedDisplayName) {
    return trimmedDisplayName;
  }

  const fullName = [user?.first_name, user?.last_name].filter(Boolean).join(' ').trim();
  if (fullName) {
    return fullName;
  }

  return user?.handle || user?.email || null;
}

function getInitials(name: string) {
  const initials = name
    .split(' ')
    .filter(Boolean)
    .map(part => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return initials || 'U';
}

export function UserTableCell({
  user,
  displayName,
  secondaryLabel,
  fallbackLabel,
}: UserTableCellProps) {
  const { t } = useTranslation();
  const resolvedDisplayName =
    getDisplayName(user, displayName) || fallbackLabel || t('common.unknownUser');
  const linkUserId = user?.id || null;
  const resolvedSecondaryLabel = secondaryLabel ?? (user?.handle ? `@${user.handle}` : null);
  const content = (
    <EntityCell
      title={resolvedDisplayName}
      description={resolvedSecondaryLabel}
      leading={
        <Avatar aria-hidden="true" className="size-8 sm:size-10">
          <AvatarImage src={user?.avatar || undefined} alt="" />
          <AvatarFallback>{getInitials(resolvedDisplayName)}</AvatarFallback>
        </Avatar>
      }
    />
  );

  return linkUserId ? (
    <Link to="/user/$id" params={{ id: linkUserId }} className="block text-left hover:underline">
      {content}
    </Link>
  ) : (
    content
  );
}
