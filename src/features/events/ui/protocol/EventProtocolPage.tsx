import { useEffect, useRef, useState } from 'react';
import { AccessDenied } from '@/features/auth/ui/AccessDenied';
import { localizeAppError } from '@/features/shared/errors';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { PageSkeleton } from '@/features/shared/ui/feedback';
import { RichTextPreview } from '@/features/shared/ui/rich-text';
import { Button } from '@/features/shared/ui/ui/button';
import type { ProtocolWorkflowAction } from '@/zero/event-protocols/schema';
import { serverConfirmed } from '@/zero/mutate-with-server-check';
import { mutators } from '@/zero/mutators';
import { useQuery, useZero } from '@/zero/observed-query';
import { queries } from '@/zero/queries';
import { usePermissions } from '@/zero/rbac';
import { ProtocolDocumentEditor } from './ProtocolDocumentEditor';
import { EventProtocolReport } from './EventProtocolReport';
import { ProtocolBallot } from './ProtocolWorkflow';
import { useProtocolWorkspace } from './useProtocolWorkspace';
import './event-protocol-print.css';

const copy = 'features.events.protocol';

export function EventProtocolPage({ eventId }: { eventId: string }) {
  const { t } = useTranslation();
  const {
    state,
    stateResult,
    workspace,
    canEditText,
    minutes,
    minutesResult,
    accessToken,
    viewerId,
    authLoading,
    busy,
    setBusy,
    error,
    setError,
    load,
    run: runAction,
  } = useProtocolWorkspace(eventId, 'document');
  const zero = useZero();
  const { isParticipant, isLoading } = usePermissions({ eventId });
  const [manager, managerResult] = useQuery(queries.eventProtocols.managerAccess({ eventId }));
  const canDraft = !!manager || !!minutes;
  const [published, publishedResult] = useQuery(
    queries.eventProtocols.latestPublished({ eventId })
  );
  const [showPublished, setShowPublished] = useState(false);
  const [selectedVersion, setSelectedVersion] = useState<number>();
  const [previousVersion, previousResult] = useQuery(
    selectedVersion === undefined
      ? undefined
      : queries.eventProtocols.latestPublished({ eventId, version: selectedVersion })
  );
  const publication = selectedVersion === undefined ? published : previousVersion;
  const [unsaved, setUnsaved] = useState(false);
  const [notice, setNotice] = useState(false);
  const initialized = useRef<string>(undefined);

  useEffect(() => {
    if (!canDraft || state || !accessToken || authLoading || stateResult.type !== 'complete')
      return;
    if (initialized.current === eventId) return;
    initialized.current = eventId;
    void serverConfirmed(zero.mutate(mutators.eventProtocols.createDraft({ eventId })))
      .then(load)
      .catch(setError);
  }, [accessToken, authLoading, canDraft, eventId, load, setError, state, stateResult.type, zero]);

  const working = !!workspace && !showPublished;
  const visibleSnapshot = workspace?.frozen ?? workspace?.live;
  const phaseLabel = workspace?.phase === 'final_vote' || workspace?.phase === 'approved';

  async function review() {
    if (busy || authLoading || !accessToken) return;
    setBusy(true);
    setError(null);
    setNotice(false);
    try {
      if (!state)
        await serverConfirmed(zero.mutate(mutators.eventProtocols.createDraft({ eventId })));
      setShowPublished(false);
      await load();
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }

  function run(action: ProtocolWorkflowAction) {
    setNotice(false);
    return runAction(action);
  }

  async function publish() {
    if (workspace?.phase !== 'approved' || !workspace.frozenHash || busy) return;
    setBusy(true);
    setError(null);
    try {
      await serverConfirmed(
        zero.mutate(
          mutators.eventProtocols.publish({
            eventId,
            revision: workspace.revision,
            previewHash: workspace.frozenHash,
            requestId: crypto.randomUUID(),
          })
        )
      );
      setSelectedVersion(undefined);
      setShowPublished(true);
      setNotice(true);
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }

  if (
    [managerResult.type, minutesResult.type, stateResult.type, publishedResult.type].includes(
      'error'
    )
  ) {
    return (
      <p role="alert" className="p-6">
        {t(copy + '.loadFailed')}
      </p>
    );
  }
  if (
    [managerResult.type, minutesResult.type, stateResult.type, publishedResult.type].some(
      type => type !== 'complete'
    ) ||
    (!canDraft && !published && !state && isLoading)
  ) {
    return <PageSkeleton />;
  }
  if (!canDraft && !published && !state && !isParticipant()) return <AccessDenied />;

  const sessionMissing = (canDraft || state) && !authLoading && !accessToken;
  const pending = workspace?.entries.some(entry => entry.state === 'pending');

  const toolbar = (
    <>
      {published && !working && published.version > 1 ? (
        <select
          data-action-id="events.protocol.report.select-version"
          aria-label={t(copy + '.selectVersion')}
          className="border-input bg-background rounded-md border px-3 py-2 text-sm"
          value={selectedVersion ?? ''}
          onChange={event =>
            setSelectedVersion(event.target.value ? Number(event.target.value) : undefined)
          }
        >
          <option value="">{t(copy + '.version', { number: published.version })}</option>
          {Array.from({ length: published.version - 1 }, (_, index) => {
            const number = published.version - index - 1;
            return (
              <option key={number} value={number}>
                {t(copy + '.version', { number })}
              </option>
            );
          })}
        </select>
      ) : null}
      {publication && !working ? (
        <Button
          size="sm"
          variant="outline"
          onClick={() => window.print()}
          data-action-id="events.protocol.report.print"
        >
          {t(copy + '.print')}
        </Button>
      ) : null}
      {published && working ? (
        <Button
          size="sm"
          variant="outline"
          disabled={unsaved}
          onClick={() => setShowPublished(true)}
          data-action-id="events.protocol.report.show-published"
          data-action-kind="interaction"
        >
          {t(copy + '.showPublished')}
        </Button>
      ) : null}
      {(canDraft || state) && !working ? (
        <Button
          size="sm"
          disabled={busy || authLoading || !accessToken}
          onClick={() => void review()}
          data-action-id="events.protocol.draft.review"
        >
          {t(copy + '.' + (!state ? 'create' : 'open'))}
        </Button>
      ) : null}
      {working && workspace?.manager && workspace.phase === 'draft' ? (
        <Button
          size="sm"
          disabled={busy || unsaved}
          onClick={() => void run({ action: 'beginSuggestions' })}
          data-action-id="events.protocol.draft.open-suggestions"
        >
          {t(copy + '.beginSuggestions')}
        </Button>
      ) : null}
      {working && workspace?.manager && workspace.phase === 'suggestions' ? (
        <Button
          size="sm"
          disabled={busy || unsaved || !!pending || !!workspace.round?.open}
          onClick={() =>
            void run({
              action: 'submitFinal',
              revision: workspace.revision,
              previewHash: workspace.hash,
            })
          }
          data-action-id="events.protocol.draft.submit-final"
        >
          {t(copy + '.submitFinal')}
        </Button>
      ) : null}
      {working && workspace?.manager && workspace.phase === 'approved' ? (
        <Button
          size="sm"
          disabled={busy}
          onClick={() => void publish()}
          data-action-id="events.protocol.draft.publish"
        >
          {t(copy + '.publish')}
        </Button>
      ) : null}
    </>
  );

  return (
    <main className="w-full">
      {sessionMissing || error ? (
        <p role="alert" className="text-destructive text-sm">
          {sessionMissing ? t(copy + '.signInToPreview') : localizeAppError(error)}
        </p>
      ) : null}
      {notice ? <p role="status">{t(copy + '.publishedNotice')}</p> : null}
      {working && workspace && visibleSnapshot ? (
        <section className="space-y-4 print:hidden">
          <ProtocolDocumentEditor
            key={`${eventId}:${viewerId ?? ''}`}
            eventId={eventId}
            workspace={workspace}
            canEditText={canEditText}
            snapshot={visibleSnapshot}
            toolbar={toolbar}
            busy={busy}
            run={run}
            refresh={load}
            onUnsavedChange={setUnsaved}
          />
          {phaseLabel ? (
            <p className="text-muted-foreground text-sm">{t(copy + '.frozen')}</p>
          ) : null}
          {workspace.round && !workspace.round.entryId ? (
            <ProtocolBallot key={workspace.round.id} workspace={workspace} busy={busy} run={run} />
          ) : null}
          {workspace.manager && workspace.archived.length ? (
            <details className="space-y-2 rounded-lg border p-3">
              <summary className="cursor-pointer font-medium">{t(copy + '.archive')}</summary>
              {workspace.archived.map(item => (
                <div key={item.id} className="border-t pt-2">
                  <p>{item.title || t(copy + '.untitledItem')}</p>
                  <RichTextPreview content={item.children} includeNonTextBlocks />
                </div>
              ))}
            </details>
          ) : null}
        </section>
      ) : publication ? (
        <section className="print:hidden">
          <ProtocolDocumentEditor
            key={`publication-${publication.version}`}
            eventId={eventId}
            snapshot={publication.content}
            toolbar={toolbar}
            busy={busy}
            run={run}
            refresh={load}
            onUnsavedChange={setUnsaved}
          />
        </section>
      ) : (
        <div className="space-y-4 pt-7">
          <div className="flex justify-end gap-4">{toolbar}</div>
          {selectedVersion !== undefined && previousResult.type !== 'complete' ? (
            previousResult.type === 'error' ? (
              <p role="alert">{t(copy + '.loadFailed')}</p>
            ) : (
              <PageSkeleton />
            )
          ) : (
            <p className="text-muted-foreground text-sm">{t(copy + '.notPublished')}</p>
          )}
        </div>
      )}
      {publication ? (
        <div data-event-protocol-print className="hidden print:block">
          <EventProtocolReport
            eventId={eventId}
            snapshot={publication.content}
            publication={{
              version: publication.version,
              publishedAt: publication.published_at,
              author: publication.published_by_name,
            }}
          />
        </div>
      ) : null}
    </main>
  );
}
