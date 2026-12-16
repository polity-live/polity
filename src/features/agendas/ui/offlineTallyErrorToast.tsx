import { Link } from '@tanstack/react-router';
import type { ExternalToast } from '@/features/shared/ui/ui/sonner';
import { translate as translateText } from '@/features/shared/hooks/use-translation';
import { NO_VOTING_PASSWORD_ERROR } from '@/features/notifications/utils/voting-password-error-toast';
import { localizeAppError, parseAppError } from '@/features/shared/errors';

export { isVotingPasswordError as isOfflineTallyPasswordError } from '@/features/notifications/utils/voting-password-error-toast';

export function getOfflineTallyErrorFeedback(message: string) {
  const error = parseAppError(message);
  return {
    message: error ? localizeAppError(error) : message,
    canOpenRoster:
      error?.code === 'offline_tally_exceeds_limit' ||
      error?.code === 'offline_tally_candidate_exceeds_limit' ||
      message.includes('Offline election totals exceed the current cap') ||
      message.includes('Offline vote totals cannot exceed'),
  };
}

function buildNoVotingPasswordDescription(message: string, userId?: string | null) {
  const settingsHref = userId ? `/user/${userId}/settings?tab=passwords` : null;

  if (!settingsHref) {
    return `${message} ${translateText('common.votingPassword.missingSettingsSuffix')}`;
  }

  return (
    <span>
      {message} {translateText('common.votingPassword.missingSettingsPrefix')}{' '}
      <Link
        data-action-id="agendas.offline-tally.password-settings.navigate"
        data-action-kind="navigation"
        to={settingsHref}
        className="font-medium underline underline-offset-4"
      >
        {translateText('common.votingPassword.settingsLink')}
      </Link>{' '}
      {translateText('common.votingPassword.continueSuffix')}
    </span>
  );
}

export function buildOfflineTallyErrorToast({
  message,
  userId,
  action,
}: {
  message: string;
  userId?: string | null;
  action?: ExternalToast['action'];
}): ExternalToast {
  return {
    description:
      message === NO_VOTING_PASSWORD_ERROR
        ? buildNoVotingPasswordDescription(message, userId)
        : message,
    action,
  };
}
