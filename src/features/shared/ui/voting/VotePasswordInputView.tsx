import { useId, type ClipboardEvent, type KeyboardEvent, type RefObject } from 'react';

import { Link } from '@tanstack/react-router';
import { localizeAppError, parseAppError } from '@/features/shared/errors';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { FormControlInput } from '@/features/shared/ui/form';
import { cn } from '@/features/shared/utils/utils';

const NO_VOTING_PASSWORD_ERROR = 'No voting password set. Please set your voting PIN first.';

interface VotePasswordInputViewProps {
  'data-action-id'?: string;
  digits: string[];
  inputRefs: RefObject<(HTMLInputElement | null)[]>;
  onChange: (index: number, value: string) => void;
  onKeyDown: (index: number, event: KeyboardEvent<HTMLInputElement>) => void;
  onPaste: (event: ClipboardEvent) => void;
  error?: string | null;
  noVotingPasswordSettingsHref?: string;
  isLoading?: boolean;
  className?: string;
}

export function VotePasswordInputView({
  'data-action-id': actionId,
  digits,
  inputRefs,
  onChange,
  onKeyDown,
  onPaste,
  error,
  noVotingPasswordSettingsHref,
  isLoading,
  className,
}: VotePasswordInputViewProps) {
  const { t } = useTranslation();
  const promptId = useId();
  const errorId = useId();
  const parsedError = parseAppError(error);
  const visibleError = parsedError ? localizeAppError(parsedError) : error;
  const showNoVotingPasswordLink =
    (parsedError?.code === 'voting_password_missing' || error === NO_VOTING_PASSWORD_ERROR) &&
    Boolean(noVotingPasswordSettingsHref);

  return (
    <div data-action-id={actionId} className={cn('space-y-3', className)}>
      <p id={promptId} className="text-muted-foreground text-center text-sm">
        {t('features.events.voting.enterPin')}
      </p>
      <div
        role="group"
        aria-labelledby={promptId}
        aria-describedby={visibleError ? errorId : undefined}
        className="flex justify-center gap-2 sm:gap-3"
        onPaste={onPaste}
      >
        {digits.map((digit: any, index: number) => (
          <FormControlInput
            key={index}
            ref={element => {
              inputRefs.current[index] = element;
            }}
            type="password"
            aria-label={t('auth.verify.digitLabel', { position: index + 1 })}
            aria-invalid={Boolean(visibleError) || undefined}
            inputMode="numeric"
            maxLength={1}
            value={digit}
            onChange={event => onChange(index, event.target.value)}
            onKeyDown={event => onKeyDown(index, event)}
            disabled={isLoading}
            className="h-14 max-w-14 min-w-0 flex-1 text-center text-2xl"
            autoComplete="off"
          />
        ))}
      </div>
      {visibleError ? (
        <p id={errorId} role="alert" className="text-destructive text-center text-sm">
          {visibleError}
          {showNoVotingPasswordLink ? (
            <>
              {' '}
              <Link
                to={noVotingPasswordSettingsHref}
                className="font-medium underline underline-offset-4"
              >
                {t('common.votingPassword.openSettingsToContinue')}
              </Link>
            </>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}
