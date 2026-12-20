import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Value } from 'platejs';
import {
  DocumentEditorSurface,
  documentEditorContentClass,
} from '@/features/editor/ui/EditorViewShell';
import { EditorHeader } from '@/features/editor/ui/EditorHeader';
import { SuggestionViewToggle } from '@/features/editor/ui/SuggestionViewToggle';
import { VersionControl } from '@/features/editor/ui/VersionControl';
import { localizeAppError, parseAppError } from '@/features/shared/errors';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { richTextToFormValue, toRichTextValue } from '@/features/shared/logic/richText';
import { ShareButton } from '@/features/shared/ui/action-buttons/ShareButton';
import { PlateEditor } from '@/features/shared/ui/kit-platejs/plate-editor';
import { RichTextPreview } from '@/features/shared/ui/rich-text';
import { SuggestionActionsContext } from '@/features/shared/ui/kit-platejs/suggestion-callbacks-context';
import type { TDiscussion } from '@/features/shared/ui/kit-platejs/discussion-plugin';
import { Button } from '@/features/shared/ui/ui/button';
import { BadgeControl } from '@/features/shared/ui/status/StatusBadges';
import type { ResolvedSuggestion } from '@/features/shared/ui/ui-platejs/use-resolve-suggestion';
import { useAuth } from '@/providers/auth-provider';
import { collectSuggestionIds } from '@/zero/documents/shared-mutators';
import type { ProtocolSnapshot, ProtocolWorkflowAction } from '@/zero/event-protocols/schema';
import { serverConfirmed } from '@/zero/mutate-with-server-check';
import { mutators } from '@/zero/mutators';
import { useZero } from '@/zero/observed-query';
import {
  agendaHeadingKey,
  ProtocolAgendaContext,
  protocolEditorPlugins,
} from './ProtocolAgendaHeading';
import { ProtocolBallot, type ProtocolWorkspace } from './ProtocolWorkflow';
import { useProtocolSuggestionDrafts } from './useProtocolSuggestionDrafts';
import {
  applyLocalSuggestion,
  bodyValue,
  findDiscussionAnchor,
  paragraph,
  projectProtocolSection,
  restoreProtocolDrafts,
  sectionsInValue,
  withoutComments,
} from './protocol-editor-content';

const copy = 'features.events.protocol';
const unchanged = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const suggestionId = (suggestion: ResolvedSuggestion) =>
  suggestion.keyId?.replace(/^suggestion_/, '') ?? suggestion.suggestionId;
interface Edit {
  value: Value;
  revision: number;
  failure?: unknown;
  inFlight?: boolean;
  saved?: boolean;
}

export function ProtocolDocumentEditor({
  eventId,
  agendaItemId,
  canEditText = false,
  workspace,
  snapshot,
  toolbar,
  busy,
  run,
  refresh,
  onUnsavedChange,
}: {
  eventId: string;
  agendaItemId?: string;
  canEditText?: boolean;
  workspace?: ProtocolWorkspace;
  snapshot: ProtocolSnapshot;
  toolbar?: ReactNode;
  busy: boolean;
  run: (action: ProtocolWorkflowAction) => Promise<boolean>;
  refresh: () => Promise<void>;
  onUnsavedChange?: (unsaved: boolean) => void;
}) {
  const { t } = useTranslation();
  const { user, session } = useAuth();
  const zero = useZero();
  const [directMode, setDirectMode] = useState(false);
  const draft = !agendaItemId && workspace?.phase === 'draft' && canEditText;
  const proposalPhase = workspace?.phase === 'suggestions';
  const editing = draft || (proposalPhase && canEditText && directMode);
  const suggesting = proposalPhase && !editing;
  const discussing = suggesting || (draft && workspace.manager);
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const [confirmationErrors, setConfirmationErrors] = useState<Record<string, string>>({});
  const privateSuggestions = useProtocolSuggestionDrafts({
    eventId,
    viewerId: user?.id,
    accessToken: session?.access_token,
    enabled: proposalPhase,
    serverDrafts: workspace?.suggestionDrafts,
  });
  const [annotations, setAnnotations] = useState<{ signature: string; value: Value }>();
  const [cancelledDrafts, setCancelledDrafts] = useState(0);
  const [versionBusy, setVersionBusy] = useState(false);
  // Keep the latest editor and command state available to the shared Plate polling callback.
  const editorValue = useRef<Value>([]);
  const discussionSync = useRef<(value: TDiscussion[]) => void>(() => undefined);
  const onDiscussionsChange = useCallback(
    (value: TDiscussion[]) => discussionSync.current(value),
    []
  );
  const pendingThreads = useRef(new Set<string>());
  const savedRevisions = useRef(new Map<string, number>());
  const editsRef = useRef(edits);
  editsRef.current = edits;

  const allEntries = workspace?.entries;
  const entries = useMemo(
    () =>
      agendaItemId
        ? allEntries?.filter(entry => entry.agenda_item_id === agendaItemId)
        : allEntries,
    [agendaItemId, allEntries]
  );
  const items = useMemo(
    () => (agendaItemId ? snapshot.items.filter(item => item.id === agendaItemId) : snapshot.items),
    [agendaItemId, snapshot.items]
  );
  const proposalIds = useMemo(() => {
    let number = 0;
    return new Map(
      (allEntries ?? []).flatMap(entry =>
        entry.kind === 'suggestion' ? [[entry.id, `CR-${++number}`] as const] : []
      )
    );
  }, [allEntries]);
  const submittedIds = useMemo(
    () => new Set((allEntries ?? []).map(entry => entry.thread.nativeId)),
    [allEntries]
  );
  const ownDrafts = useMemo(
    () =>
      [...privateSuggestions.drafts.values()].filter(
        proposal =>
          !!proposal.markup &&
          !submittedIds.has(proposal.nativeId) &&
          (!agendaItemId || proposal.agendaItemId === agendaItemId)
      ),
    [agendaItemId, privateSuggestions.drafts, submittedIds]
  );
  const { discussions, directory } = useMemo(() => {
    const directory: Record<string, { id: string; name: string; avatarUrl: string }> = {};
    const discussions: TDiscussion[] = [];
    for (const entry of entries ?? []) {
      const { thread } = entry;
      const author = entry.authorId ?? '';
      if (author) directory[author] = { id: author, name: entry.author_name ?? '', avatarUrl: '' };
      for (const reply of thread.replies) {
        directory[reply.userId] ??= { id: reply.userId, name: reply.name ?? '', avatarUrl: '' };
      }
      const crId = proposalIds.get(entry.id);
      discussions.push({
        id: thread.nativeId,
        userId: author,
        title: thread.title,
        crId,
        createdAt: new Date(entry.createdAt),
        isResolved: thread.resolved,
        confirmationStatus: crId ? 'confirmed' : undefined,
        changeRequestEntityId: crId ? entry.id : undefined,
        changeRequestStatus: crId ? (entry.state === 'pending' ? 'open' : entry.state) : undefined,
        votingStatus: crId && entry.state !== 'pending' ? 'completed' : undefined,
        comments: thread.replies.map(reply => ({
          id: reply.id,
          discussionId: thread.nativeId,
          createdAt: new Date(reply.createdAt),
          userId: reply.userId,
          contentRich: toRichTextValue(reply.content),
          isEdited: reply.edited,
        })),
      });
    }
    for (const proposal of ownDrafts) {
      discussions.push({
        id: proposal.nativeId,
        userId: user?.id ?? '',
        title: proposal.title ?? undefined,
        crId: proposal.nativeId,
        displayCrId: t(`${copy}.privateSuggestion`),
        confirmationStatus: 'pending',
        createdAt: new Date(proposal.updatedAt),
        comments: [],
        isResolved: false,
      });
    }
    return { discussions, directory };
  }, [entries, ownDrafts, proposalIds, t, user?.id]);
  const currentUser = useMemo(() => {
    if (!user) return undefined;
    const name = session?.user?.user_metadata?.full_name ?? session?.user?.user_metadata?.name;
    return {
      id: user.id,
      name: directory[user.id]?.name || String(name ?? t(`${copy}.authorUnknown`)),
    };
  }, [directory, session?.user, t, user]);
  const users = useMemo(
    () =>
      currentUser
        ? { ...directory, [currentUser.id]: { ...currentUser, avatarUrl: '' } }
        : directory,
    [currentUser, directory]
  );
  const agenda = useMemo(
    () => ({
      eventId,
      timeZone: snapshot.timeZone,
      items: new Map(snapshot.items.map((item, index) => [item.id, { item, order: index + 1 }])),
    }),
    [eventId, snapshot]
  );

  const chosen = useMemo(
    () =>
      selected &&
      new Set(
        discussions
          .filter(thread =>
            [
              thread.id,
              thread.crId,
              thread.displayCrId,
              thread.changeRequestEntityId,
              thread.title,
            ].some(alias => alias && selected.has(alias))
          )
          .map(thread => thread.id)
      ),
    [discussions, selected]
  );
  const { projected, unanchoredDrafts } = useMemo(() => {
    const unanchoredDrafts = new Set<string>();
    const projected = items.flatMap(item => {
      const body =
        item.note && (!Array.isArray(item.note) || item.note.length)
          ? bodyValue(item.note, item.id)
          : [];
      const draftEdit = editing ? edits[item.id] : undefined;
      const attached = discussing
        ? (entries ?? []).filter(entry => entry.agenda_item_id === item.id)
        : [];
      const marked = suggesting ? workspace.sectionSuggestions?.[item.id] : undefined;
      const restored = restoreProtocolDrafts(
        marked
          ? bodyValue(marked.value, item.id)
          : (draftEdit?.value ?? (body.length ? body : [paragraph(`${item.id}-block-0`)])),
        suggesting ? ownDrafts.filter(proposal => proposal.agendaItemId === item.id) : [],
        workspace?.sectionRevisions[item.id] ?? 0
      );
      restored.needsReview.forEach(id => unanchoredDrafts.add(id));
      const content = projectProtocolSection(restored.value, attached, chosen);
      const bodyBlocks = content.length ? content : [paragraph(`${item.id}-block-0`)];
      if (agendaItemId) return bodyBlocks;
      return [
        {
          type: agendaHeadingKey,
          id: `heading-${item.id}`,
          agendaItemId: item.id,
          structureProtected: true,
          children: [{ text: '' }],
        },
        ...bodyBlocks,
      ];
    });
    return { projected, unanchoredDrafts };
  }, [
    editing,
    discussing,
    edits,
    entries,
    ownDrafts,
    chosen,
    items,
    agendaItemId,
    suggesting,
    workspace?.sectionRevisions,
    workspace?.sectionSuggestions,
  ]);

  const remoteSignature = JSON.stringify([
    items,
    entries,
    workspace?.phase,
    editing,
    workspace?.sectionSuggestions,
    workspace?.round?.open ? workspace.round.entryId : null,
    selected ? [...selected] : null,
  ]);
  const visibleValue = annotations?.signature === remoteSignature ? annotations.value : projected;
  // Submitting or resolving a proposal replaces marked Slate leaves. Remount
  // at that boundary so open discussions cannot render detached leaves.
  const editorKey = JSON.stringify([
    workspace?.documentId,
    agendaItemId,
    workspace?.phase,
    editing,
    cancelledDrafts,
    suggesting ? items.map(item => workspace.sectionRevisions[item.id] ?? 0) : null,
    entries?.filter(entry => entry.kind === 'suggestion').map(entry => [entry.id, entry.state]),
  ]);
  useEffect(() => {
    editorValue.current = visibleValue;
  }, [visibleValue]);

  useEffect(() => {
    if (!proposalPhase || !canEditText) setDirectMode(false);
  }, [proposalPhase, canEditText]);

  useEffect(() => {
    if (!workspace) return;
    const synced = Object.entries(edits).filter(
      ([id, edit]) => edit.saved && (workspace.sectionRevisions[id] ?? 0) > edit.revision
    );
    if (synced.length) {
      setEdits(current => {
        const next = { ...current };
        for (const [id, edit] of synced) {
          if (current[id] === edit) Reflect.deleteProperty(next, id);
        }
        return next;
      });
    }
  }, [edits, workspace]);

  useEffect(() => {
    if (!editing || !workspace) return;
    const queued = Object.entries(edits).filter(
      ([, edit]) => !edit.saved && !edit.failure && !edit.inFlight
    );
    if (!queued.length) return;
    const timer = setTimeout(() => {
      setEdits(current => {
        const next = { ...current };
        for (const [id, edit] of queued) {
          if (current[id] === edit) next[id] = { ...edit, inFlight: true };
        }
        return next;
      });
      void Promise.all(
        queued.map(async ([id, edit]) => {
          try {
            await serverConfirmed(
              zero.mutate(
                mutators.eventProtocols.saveNote({
                  eventId,
                  agendaItemId: id,
                  revision: workspace.revision,
                  sectionRevision: edit.revision,
                  content: richTextToFormValue(edit.value),
                })
              )
            );
            savedRevisions.current.set(id, edit.revision + 1);
            setEdits(current => {
              const latest = current[id];
              if (!latest) return current;
              if (latest.value !== edit.value) {
                return { ...current, [id]: { value: latest.value, revision: edit.revision + 1 } };
              }
              return { ...current, [id]: { ...latest, inFlight: false, saved: true } };
            });
            await refresh();
          } catch (failure) {
            setEdits(current =>
              current[id]
                ? { ...current, [id]: { ...current[id], failure, inFlight: false } }
                : current
            );
          }
        })
      );
    }, 420);
    return () => clearTimeout(timer);
  }, [editing, edits, eventId, refresh, workspace, zero]);

  const unsaved =
    Object.keys(edits).length > 0 ||
    privateSuggestions.saving ||
    Object.keys(privateSuggestions.failures).length > 0;
  useEffect(() => {
    onUnsavedChange?.(unsaved);
    return () => onUnsavedChange?.(false);
  }, [onUnsavedChange, unsaved]);

  function onChange(next: Value) {
    const sections = sectionsInValue(next, agendaItemId);
    if (
      !sections ||
      !unchanged(
        [...sections.keys()],
        items.map(item => item.id)
      )
    ) {
      setAnnotations({ signature: remoteSignature, value: [...projected] });
      editorValue.current = projected;
      return;
    }
    editorValue.current = next;
    const before = sectionsInValue(projected, agendaItemId);
    for (const [id, marked] of sections) {
      const value = withoutComments(marked.length ? marked : [paragraph(`${id}-block-0`)]);
      const original = withoutComments(before?.get(id) ?? []);
      if (unchanged(value, original)) continue;
      const revision = Math.max(
        workspace?.sectionRevisions[id] ?? 0,
        savedRevisions.current.get(id) ?? 0
      );
      if (editing) {
        setEdits(current => ({
          ...current,
          [id]: {
            ...current[id],
            value,
            saved: false,
            revision: current[id]?.saved ? revision : (current[id]?.revision ?? revision),
          },
        }));
      } else if (suggesting) {
        const currentIds = collectSuggestionIds(value);
        for (const nativeId of currentIds) {
          if (submittedIds.has(nativeId)) continue;
          const previous = privateSuggestions.drafts.get(nativeId);
          privateSuggestions.stage({
            nativeId,
            agendaItemId: id,
            sectionRevision: previous?.sectionRevision ?? revision,
            markup: richTextToFormValue(applyLocalSuggestion(value, nativeId).markup),
            title: previous?.title,
          });
        }
        for (const nativeId of collectSuggestionIds(original)) {
          const previous = privateSuggestions.drafts.get(nativeId);
          if (!currentIds.has(nativeId) && previous?.markup && !submittedIds.has(nativeId)) {
            privateSuggestions.stage({ ...previous, markup: null });
          }
        }
      }
    }
    setAnnotations({ signature: remoteSignature, value: next });
  }

  discussionSync.current = updated => {
    const sections = sectionsInValue(editorValue.current, agendaItemId);
    if (!sections || !discussing) return;
    const stored = new Map((entries ?? []).map(entry => [entry.thread.nativeId, entry]));
    for (const thread of updated) {
      const previous = stored.get(thread.id);
      const privateDraft = privateSuggestions.drafts.get(thread.id);
      if (!previous && privateDraft?.markup) {
        if (thread.title !== (privateDraft.title ?? undefined))
          privateSuggestions.stage({ ...privateDraft, title: thread.title });
        continue;
      }
      const original = discussions.find(discussion => discussion.id === thread.id);
      const anchor = previous
        ? { agendaItemId: previous.agenda_item_id, anchors: [] }
        : findDiscussionAnchor(sections, thread.id);
      if (!anchor || pendingThreads.current.has(thread.id)) continue;
      const comments = new Map(original?.comments.map(comment => [comment.id, comment]));
      const replies = thread.comments
        .filter(
          comment =>
            comment.userId === user?.id &&
            !unchanged(comment.contentRich, comments.get(comment.id)?.contentRich)
        )
        .map(comment => ({ id: comment.id, content: richTextToFormValue(comment.contentRich) }));
      const removedReplyIds = (original?.comments ?? [])
        .filter(
          comment =>
            comment.userId === user?.id && !thread.comments.some(other => other.id === comment.id)
        )
        .map(comment => comment.id);
      if (
        !replies.length &&
        !removedReplyIds.length &&
        thread.title === original?.title &&
        thread.isResolved === (original?.isResolved ?? false)
      )
        continue;
      pendingThreads.current.add(thread.id);
      void run({
        action: 'saveDiscussion',
        ...anchor,
        nativeId: thread.id,
        entryId: previous?.id,
        title: thread.title,
        resolved: thread.isResolved,
        replies,
        removedReplyIds,
      })
        .then(saved => {
          if (saved) setAnnotations(undefined);
        })
        .finally(() => pendingThreads.current.delete(thread.id));
    }
  };

  async function finishSuggestion(suggestion: ResolvedSuggestion, submit: boolean) {
    const id = suggestionId(suggestion);
    const local = privateSuggestions.drafts.get(id);
    if (!local?.markup) return;
    setConfirmationErrors(current => {
      const next = { ...current };
      Reflect.deleteProperty(next, id);
      return next;
    });
    if (submit) {
      const { markup, text } = applyLocalSuggestion(toRichTextValue(local.markup), id);
      if (
        !(await run({
          action: 'suggest',
          nativeId: id,
          title: suggestion.title ?? local.title ?? undefined,
          agendaItemId: local.agendaItemId,
          sectionRevision: local.sectionRevision,
          suggestionRevision: workspace?.sectionSuggestions?.[local.agendaItemId]?.revision ?? 0,
          content: richTextToFormValue(text),
          markup: richTextToFormValue(markup),
        }))
      ) {
        await refresh();
        setConfirmationErrors(current => ({
          ...current,
          [id]: t(`${copy}.confirmSuggestionFailed`),
        }));
        return;
      }
      setSelected(null);
      // The confirmed workspace replaces the local mark. A Zero refresh may
      // still be in flight when the action returns, so keep the mark until then.
      return;
    }
    privateSuggestions.stage({ ...local, markup: null });
    setAnnotations(undefined);
    setCancelledDrafts(count => count + 1);
  }

  async function versionAction(action: ProtocolWorkflowAction) {
    if (Object.keys(editsRef.current).length) throw new Error(t(`${copy}.waitForAutosave`));
    setVersionBusy(true);
    try {
      if (!(await run(action))) throw new Error(t(`${copy}.loadFailed`));
    } finally {
      setVersionBusy(false);
    }
  }

  const failed = Object.entries(edits).find(([, edit]) => edit.failure);
  const needsReview = suggesting
    ? (entries ?? []).filter(
        entry => entry.kind === 'suggestion' && entry.state === 'pending' && !entry.canApply
      )
    : [];
  const reviewDrafts = ownDrafts.filter(proposal => unanchoredDrafts.has(proposal.nativeId));
  const reviewIds = new Set([
    ...needsReview.map(entry => entry.thread.nativeId),
    ...reviewDrafts.map(proposal => proposal.nativeId),
  ]);
  const needsReviewLabel = t(`${copy}.needsReview`);
  const findTopic = (id: string) => agenda.items.get(id)?.item.title;
  const obsoleteVote =
    proposalPhase &&
    workspace.round?.result === 'obsolete' &&
    entries?.find(
      entry => entry.id === workspace.round?.entryId && entry.state === 'pending' && !entry.canApply
    );
  const modeButton =
    proposalPhase && canEditText ? (
      <Button
        type="button"
        data-action-id="events.protocol.editor.switch-mode"
        data-action-kind="interaction"
        variant="outline"
        size="sm"
        disabled={busy || Object.keys(edits).length > 0}
        onClick={() => setDirectMode(mode => !mode)}
      >
        {t(`${copy}.${editing ? 'proposeChanges' : 'editText'}`)}
      </Button>
    ) : null;
  const suggestionFilter =
    suggesting && discussions.some(discussion => discussion.crId) ? (
      <SuggestionViewToggle
        discussions={discussions.map(thread =>
          reviewIds.has(thread.id)
            ? { ...thread, title: [thread.title, needsReviewLabel].filter(Boolean).join(' · ') }
            : thread
        )}
        selectedCrIds={selected}
        onSelectedCrIdsChange={setSelected}
      />
    ) : null;
  const editor = (
    <>
      {obsoleteVote ? (
        <p role="status" className="text-muted-foreground text-sm">
          {t(`${copy}.obsoleteProposalVote`, { proposal: proposalIds.get(obsoleteVote.id) })}
        </p>
      ) : null}
      {failed ? (
        <div className="space-y-2" role="alert">
          <p>{localizeAppError(failed[1].failure)}</p>
          <Button
            variant="outline"
            data-action-id="events.protocol.editor.retry.note"
            onClick={() => {
              setEdits(current => {
                const next = { ...current };
                if (!editing || parseAppError(failed[1].failure)?.code === 'event_protocol_stale')
                  Reflect.deleteProperty(next, failed[0]);
                else next[failed[0]] = { ...failed[1], failure: undefined };
                return next;
              });
              void refresh();
            }}
          >
            {!editing || parseAppError(failed[1].failure)?.code === 'event_protocol_stale'
              ? t(`${copy}.discardNoteChanges`)
              : t('common.actions.retry', 'Retry')}
          </Button>
        </div>
      ) : null}
      {Object.keys(privateSuggestions.failures).length ? (
        <div role="alert" className="space-y-2">
          <p>{t(`${copy}.saveSuggestionDraftFailed`)}</p>
          <Button
            size="sm"
            variant="outline"
            data-action-id="events.protocol.editor.retry.private-drafts"
            onClick={() =>
              Object.keys(privateSuggestions.failures).forEach(privateSuggestions.retry)
            }
          >
            {t('common.actions.retry', 'Retry')}
          </Button>
        </div>
      ) : null}
      {workspace && (needsReview.length > 0 || reviewDrafts.length > 0) ? (
        <div className="space-y-2 pb-4">
          {needsReview
            .filter(
              entry =>
                !chosen ||
                chosen.has(entry.thread.nativeId) ||
                (workspace.round?.open && workspace.round.entryId === entry.id)
            )
            .map(entry => {
              const voting = workspace.round?.open && workspace.round.entryId === entry.id;
              return (
                <details
                  key={entry.id}
                  className="rounded-md border p-3"
                  open={voting || chosen?.has(entry.thread.nativeId) || undefined}
                >
                  <summary className="cursor-pointer text-sm">
                    {[
                      proposalIds.get(entry.id),
                      entry.thread.title,
                      findTopic(entry.agenda_item_id),
                      needsReviewLabel,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </summary>
                  <RichTextPreview
                    content={entry.change?.before}
                    includeNonTextBlocks
                    className="my-2 line-through"
                  />
                  <RichTextPreview
                    content={entry.change?.after}
                    includeNonTextBlocks
                    className="my-2"
                  />
                  {voting ? (
                    <ProtocolBallot
                      key={workspace.round?.id}
                      workspace={workspace}
                      busy={busy}
                      run={run}
                      inline
                    />
                  ) : workspace.manager || entry.isAuthor ? (
                    <Button
                      size="sm"
                      variant="outline"
                      data-action-id="events.protocol.editor.withdraw.stale-proposal"
                      disabled={busy}
                      onClick={() => void run({ action: 'withdraw', entryId: entry.id })}
                    >
                      {t(`${copy}.withdraw`)}
                    </Button>
                  ) : null}
                </details>
              );
            })}
          {reviewDrafts
            .filter(proposal => !chosen || chosen.has(proposal.nativeId))
            .map(proposal => (
              <details
                key={proposal.nativeId}
                className="rounded-md border p-3"
                open={chosen?.has(proposal.nativeId) || undefined}
              >
                <summary className="cursor-pointer text-sm">
                  {[
                    proposal.title ?? t(`${copy}.privateSuggestion`),
                    findTopic(proposal.agendaItemId),
                    needsReviewLabel,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </summary>
                <p className="text-muted-foreground mt-2 text-sm">
                  {t(`${copy}.reviewPrivateDraft`)}
                </p>
                <RichTextPreview
                  content={
                    applyLocalSuggestion(toRichTextValue(proposal.markup), proposal.nativeId).text
                  }
                  includeNonTextBlocks
                  className="my-2"
                />
                <Button
                  size="sm"
                  variant="outline"
                  data-action-id="events.protocol.editor.cancel.private-draft"
                  data-action-kind="interaction"
                  disabled={busy}
                  onClick={() => privateSuggestions.stage({ ...proposal, markup: null })}
                >
                  {t('common.actions.cancel')}
                </Button>
              </details>
            ))}
        </div>
      ) : null}
      <div className={agendaItemId ? 'min-w-0' : 'min-h-[600px]'}>
        <ProtocolAgendaContext.Provider value={agenda}>
          <SuggestionActionsContext.Provider
            value={suggestion => {
              const id = suggestionId(suggestion);
              const entry = entries?.find(row => row.thread.nativeId === id);
              const own = privateSuggestions.drafts.get(id);
              if (!entry && own?.markup) {
                const stale =
                  own.sectionRevision !== (workspace?.sectionRevisions[own.agendaItemId] ?? 0);
                return confirmationErrors[id] || stale ? (
                  <p className="text-destructive mt-2 text-sm" role="alert">
                    {stale ? t('common.appErrors.event_protocol_stale') : confirmationErrors[id]}
                  </p>
                ) : null;
              }
              if (!suggesting || entry?.state !== 'pending') return null;
              if (workspace.round?.open && workspace.round.entryId === entry.id) {
                return (
                  <ProtocolBallot
                    key={workspace.round.id}
                    workspace={workspace}
                    busy={busy}
                    run={run}
                    inline
                  />
                );
              }
              return (
                <div className="mt-2 flex flex-wrap gap-2">
                  {!entry.canApply ? (
                    <p className="text-muted-foreground w-full text-sm">
                      {t('common.appErrors.event_protocol_stale')}
                    </p>
                  ) : null}
                  {workspace.manager && entry.canApply ? (
                    <Button
                      size="sm"
                      variant="outline"
                      data-action-id="events.protocol.editor.start.proposal-vote"
                      disabled={busy || !!workspace.round?.open}
                      onClick={() => void run({ action: 'startProposalVote', entryId: entry.id })}
                    >
                      {t(`${copy}.startProposalVote`)}
                    </Button>
                  ) : null}
                  {workspace.manager || entry.isAuthor ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      data-action-id="events.protocol.editor.withdraw.proposal"
                      disabled={busy}
                      onClick={() => void run({ action: 'withdraw', entryId: entry.id })}
                    >
                      {t(`${copy}.withdraw`)}
                    </Button>
                  ) : null}
                </div>
              );
            }}
          >
            <PlateEditor
              key={editorKey}
              documentId={workspace?.documentId}
              extraPlugins={protocolEditorPlugins}
              value={visibleValue}
              onChange={onChange}
              placeholder={t(`${copy}.note`)}
              editorVariant={agendaItemId ? 'none' : undefined}
              editorClassName={
                agendaItemId ? 'min-h-24 py-3 pl-1 md:pr-14' : documentEditorContentClass
              }
              documentTitle={(agendaItemId ? findTopic(agendaItemId) : snapshot.title) ?? undefined}
              currentMode={suggesting ? 'suggest_event' : editing ? 'edit' : 'view'}
              readOnly={(!editing && !suggesting) || versionBusy}
              isOwnerOrCollaborator={false}
              users={users}
              currentUser={currentUser}
              discussions={discussions}
              onDiscussionsChange={discussing ? onDiscussionsChange : undefined}
              onEventSuggestionConfirm={
                suggesting ? suggestion => finishSuggestion(suggestion, true) : undefined
              }
              onEventSuggestionCancel={
                suggesting ? suggestion => finishSuggestion(suggestion, false) : undefined
              }
              selectedCrIds={selected}
              onSelectedCrIdsChange={setSelected}
            />
          </SuggestionActionsContext.Provider>
        </ProtocolAgendaContext.Provider>
      </div>
    </>
  );

  if (agendaItemId) {
    return (
      <div className="min-w-0 space-y-3">
        {suggestionFilter || modeButton ? (
          <div className="flex flex-wrap justify-end gap-2">
            {modeButton}
            {suggestionFilter}
          </div>
        ) : null}
        {editor}
      </div>
    );
  }

  return (
    <DocumentEditorSurface
      compact
      heading={
        <EditorHeader
          title={snapshot.title ?? t(`${copy}.title`)}
          onTitleChange={() => undefined}
          isEditingTitle={false}
          setIsEditingTitle={() => undefined}
          canEditTitle={false}
          isSavingTitle={false}
          saveStatus={
            failed || Object.keys(privateSuggestions.failures).length
              ? 'error'
              : Object.keys(edits).length || privateSuggestions.saving
                ? 'saving'
                : 'saved'
          }
          hasUnsavedChanges={unsaved}
        />
      }
      description={draft ? t('features.editor.description') : undefined}
      toolbar={
        <>
          <ShareButton
            data-action-id="events.protocol.editor.open-share"
            url={`/event/${eventId}/protocol`}
            title={snapshot.title ?? t(`${copy}.title`)}
          />
          {workspace?.manager && user && workspace.documentId ? (
            <VersionControl
              entityType="document"
              entityId={workspace.documentId}
              currentContent={projected}
              currentUserId={user.id}
              onRestoreVersion={() => undefined}
              source={{
                versions: workspace.versions ?? [],
                readOnly: !draft,
                create: title =>
                  versionAction({ action: 'saveVersion', title, revision: workspace.revision }),
                rename: (versionId, title) =>
                  versionAction({ action: 'renameVersion', versionId, title }),
                restore: versionId =>
                  versionAction({
                    action: 'restoreVersion',
                    versionId,
                    revision: workspace.revision,
                  }),
              }}
            />
          ) : null}
          {modeButton}
          {suggestionFilter}
          {toolbar}
          {workspace ? (
            <BadgeControl variant="outline">{t(`${copy}.phase.${workspace.phase}`)}</BadgeControl>
          ) : null}
        </>
      }
    >
      {editor}
    </DocumentEditorSurface>
  );
}
