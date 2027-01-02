import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { localizeAppError, parseAppError } from '@/features/shared/errors';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { DescriptionEditor } from '@/features/shared/ui/form/DescriptionEditor';
import { RichTextPreview } from '@/features/shared/ui/rich-text';
import { Button } from '@/features/shared/ui/ui/button';
import { MAX_PROTOCOL_NOTE_LENGTH } from '@/zero/event-protocols/schema';
import { serverConfirmed } from '@/zero/mutate-with-server-check';
import { mutators } from '@/zero/mutators';
import { useQuery, useZero } from '@/zero/observed-query';
import { queries } from '@/zero/queries';
import { ProtocolDocumentEditor } from './ProtocolDocumentEditor';
import { useProtocolWorkspace } from './useProtocolWorkspace';

interface AgendaProtocolNoteProps {
  eventId: string;
  agendaItemId: string;
}

const copy = 'features.events.protocol';

export function AgendaProtocolNote({ eventId, agendaItemId }: AgendaProtocolNoteProps) {
  const { t } = useTranslation();
  const [manager] = useQuery(queries.eventProtocols.managerAccess({ eventId }));
  const {
    workspace,
    minutes,
    canEditText,
    state,
    stateResult,
    viewerId,
    authLoading,
    accessToken,
    run,
    load,
    busy,
    error,
  } = useProtocolWorkspace(eventId, 'section');
  const canDraft = !!manager || !!minutes;
  const [published] = useQuery(
    !canDraft && (!state || state.phase === 'draft')
      ? queries.eventProtocols.latestPublished({ eventId })
      : undefined
  );
  const working = !!state && state.phase !== 'draft';
  const loaded = working && workspace?.phase === state.phase ? workspace : null;
  const suggesting = loaded?.phase === 'suggestions';
  const publishedItem = published?.content.items.find(item => item.id === agendaItemId);
  const frozenItem = loaded?.frozen?.items.find(item => item.id === agendaItemId);
  const showDraft = canDraft && !working && stateResult.type !== 'error';
  const loadError =
    working && !authLoading && !accessToken
      ? t(`${copy}.signInToPreview`)
      : stateResult.type === 'error'
        ? t(`${copy}.loadFailed`)
        : error
          ? localizeAppError(error)
          : null;

  if (!canDraft && !working && !publishedItem) return null;

  return (
    <section
      className="bg-card min-w-0 space-y-3 rounded-xl border p-4"
      aria-label={t(`${copy}.title`)}
      data-agenda-surface
      data-testid="agenda-protocol"
    >
      <h2 className="font-semibold">{t(`${copy}.title`)}</h2>
      {loadError ? (
        <p role="alert" className="text-destructive text-sm">
          {loadError}
        </p>
      ) : null}
      {suggesting && loaded.live.items.some(item => item.id === agendaItemId) ? (
        <ProtocolDocumentEditor
          key={`${eventId}:${agendaItemId}:${viewerId ?? ''}`}
          eventId={eventId}
          agendaItemId={agendaItemId}
          workspace={loaded}
          canEditText={canEditText}
          snapshot={loaded.live}
          busy={busy}
          run={run}
          refresh={load}
        />
      ) : loaded && !suggesting ? (
        <>
          <p className="text-muted-foreground text-sm">{t(`${copy}.frozen`)}</p>
          <RichTextPreview content={frozenItem?.note} includeNonTextBlocks />
        </>
      ) : showDraft ? (
        <DraftProtocolNote eventId={eventId} agendaItemId={agendaItemId} />
      ) : publishedItem ? (
        <>
          <p className="text-muted-foreground text-sm">{t(`${copy}.showPublished`)}</p>
          <RichTextPreview content={publishedItem.note} includeNonTextBlocks />
        </>
      ) : working && !loaded && !loadError ? (
        <p role="status" className="text-muted-foreground text-sm">
          {t('common.loading.general')}
        </p>
      ) : null}
      <Link
        to="/event/$id/protocol"
        params={{ id: eventId }}
        className="text-primary text-sm underline underline-offset-4"
        data-action-id="events.protocol.note.open-report"
      >
        {t(`${copy}.open`)}
      </Link>
    </section>
  );
}

function DraftProtocolNote({ eventId, agendaItemId }: AgendaProtocolNoteProps) {
  const { t } = useTranslation();
  const zero = useZero();
  const [draft, draftResult] = useQuery(queries.eventProtocols.draft({ eventId }));
  const [note, noteResult] = useQuery(queries.eventProtocols.note({ eventId, agendaItemId }));
  const [edit, setEdit] = useState<{ content: string; sectionRevision: number } | null>(null);
  const [saved, setSaved] = useState<{ content: string; sectionRevision: number } | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const ready = draftResult.type === 'complete' && noteResult.type === 'complete';
  const revision = draft?.draft_revision ?? 0;
  const editable = !draft || draft.phase === 'draft';
  const sectionRevision = note?.section_revision ?? 0;
  const savedContent =
    saved && saved.sectionRevision > sectionRevision ? saved.content : note?.content;
  const conflict =
    !!edit &&
    (edit.sectionRevision !== sectionRevision ||
      parseAppError(error)?.code === 'event_protocol_stale');

  async function save() {
    if (!edit || isSaving || conflict || !editable) return;
    setIsSaving(true);
    setError(null);
    try {
      await serverConfirmed(
        zero.mutate(mutators.eventProtocols.saveNote({ eventId, agendaItemId, revision, ...edit }))
      );
      setSaved({ content: edit.content, sectionRevision: edit.sectionRevision + 1 });
      setEdit(null);
    } catch (failure) {
      setError(failure);
    } finally {
      setIsSaving(false);
    }
  }

  const value = edit?.content ?? savedContent;
  const disabled =
    !ready || !editable || isSaving || (!!saved && saved.sectionRevision > sectionRevision);
  const onChange = (content: string) => {
    setEdit(previous => ({
      content,
      sectionRevision: previous?.sectionRevision ?? sectionRevision,
    }));
    if (!conflict) setError(null);
  };
  return (
    <div className="space-y-3">
      <DescriptionEditor
        label={t('features.events.protocol.note')}
        value={value}
        maxLength={MAX_PROTOCOL_NOTE_LENGTH}
        disabled={disabled}
        onChange={onChange}
      />
      {conflict || error ? (
        <p role="alert" className="text-destructive text-sm">
          {conflict ? t('common.appErrors.event_protocol_stale') : localizeAppError(error)}
        </p>
      ) : null}
      {draftResult.type === 'error' || noteResult.type === 'error' ? (
        <p role="alert" className="text-destructive text-sm">
          {t('features.events.protocol.loadFailed')}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          disabled={!ready || !editable || !edit || isSaving || conflict}
          onClick={() => void save()}
          data-action-id="events.protocol.note.save"
        >
          {t('common.actions.save')}
        </Button>
        {conflict ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!edit || edit.sectionRevision === sectionRevision}
            onClick={() => {
              setEdit(null);
              setError(null);
            }}
            data-action-id="events.protocol.note.reload"
          >
            {t('features.events.protocol.discardNoteChanges')}
          </Button>
        ) : null}
        {saved && !edit ? (
          <span role="status" className="text-muted-foreground text-sm">
            {t('features.events.protocol.noteSaved')}
          </span>
        ) : null}
      </div>
    </div>
  );
}
