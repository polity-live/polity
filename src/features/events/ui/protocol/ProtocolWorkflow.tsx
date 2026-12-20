import { useState } from 'react';
import { useAuth } from '@/providers/auth-provider';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { Button } from '@/features/shared/ui/ui/button';
import { Input } from '@/features/shared/ui/ui/input';
import type { eventProtocolWorkspaceFn } from '@/server/event-protocol-preview';
import type { ProtocolChoice, ProtocolWorkflowAction } from '@/zero/event-protocols/schema';
import { useVotingPasswordActions, useVotingPasswordState } from '@/zero/voting-password';

export type ProtocolWorkspace = NonNullable<Awaited<ReturnType<typeof eventProtocolWorkspaceFn>>>;
type RunAction = (action: ProtocolWorkflowAction) => Promise<boolean>;
const copy = 'features.events.protocol';
const choices = ['yes', 'no', 'abstain'] as const;

export function ProtocolBallot({
  workspace,
  busy,
  run,
  inline = false,
}: {
  workspace: ProtocolWorkspace;
  busy: boolean;
  run: RunAction;
  inline?: boolean;
}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { hasVotingPassword, isLoading } = useVotingPasswordState({ userId: user?.id });
  const { verifyVotingPassword } = useVotingPasswordActions();
  const [password, setPassword] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [offline, setOffline] = useState(
    workspace.round?.offlineTally ?? { yes: 0, no: 0, abstain: 0 }
  );
  const round = workspace.round;
  if (!round) return null;
  async function cast(roundId: string, choice: ProtocolChoice) {
    if (busy || verifying) return;
    setVerifying(true);
    try {
      if (hasVotingPassword) await verifyVotingPassword(password);
      if (await run({ action: 'cast', roundId, choice })) setPassword('');
    } catch {
      // The shared PIN verifier reports verification errors.
    } finally {
      setVerifying(false);
    }
  }

  return (
    <section className={inline ? 'space-y-3 pt-2' : 'bg-card space-y-3 rounded-xl border p-4'}>
      <h2 className="font-semibold">
        {t(`${copy}.${round.entryId ? 'proposalVote' : 'finalVote'}`)}
      </h2>
      {round.result ? <p role="status">{t(`${copy}.outcomes.${round.result}`)}</p> : null}
      {round.open && round.hasVoted ? <p role="status">{t(`${copy}.voteRecorded`)}</p> : null}
      {round.open && round.canVote ? (
        <div className="space-y-2">
          {hasVotingPassword ? (
            <Input
              type="password"
              aria-label={t(`${copy}.votingPin`)}
              placeholder={t(`${copy}.votingPin`)}
              value={password}
              onChange={event => setPassword(event.target.value)}
            />
          ) : null}
          <div className="flex flex-wrap gap-2">
            {choices.map(choice => (
              <Button
                key={choice}
                type="button"
                data-action-id="events.protocol.ballot.cast.choice"
                variant="outline"
                disabled={busy || verifying || isLoading || (hasVotingPassword && !password)}
                onClick={() => void cast(round.id, choice)}
              >
                {t(`${copy}.choices.${choice}`)}
              </Button>
            ))}
          </div>
        </div>
      ) : null}
      {workspace.manager && round.open ? (
        <div className="space-y-3">
          {round.offlineLimit > 0 ? (
            <fieldset className="space-y-2">
              <legend>{t(`${copy}.offlineVotes`, { count: round.offlineLimit })}</legend>
              <div className="flex flex-wrap gap-3">
                {choices.map(choice => (
                  <label key={choice} className="w-24 space-y-1 text-sm">
                    <span>{t(`${copy}.choices.${choice}`)}</span>
                    <Input
                      type="number"
                      min={0}
                      max={round.offlineLimit}
                      value={offline[choice]}
                      onChange={event =>
                        setOffline({ ...offline, [choice]: Number(event.target.value) })
                      }
                    />
                  </label>
                ))}
              </div>
              <Button
                type="button"
                data-action-id="events.protocol.ballot.save.offline-tally"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => void run({ action: 'offlineTally', roundId: round.id, ...offline })}
              >
                {t('common.actions.save')}
              </Button>
            </fieldset>
          ) : null}
          <Button
            type="button"
            data-action-id="events.protocol.ballot.close.round"
            disabled={busy}
            onClick={() => void run({ action: 'close', roundId: round.id })}
          >
            {t(`${copy}.closeVote`)}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
