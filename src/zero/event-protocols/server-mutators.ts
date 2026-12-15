import { defineMutator } from '@rocicorp/zero';
import { throwAppError } from '@/features/shared/errors';
import { afterCommit } from '@/server/after-commit';
import { rows, sqlTransaction } from '@/server/transaction';
import { zql } from '../schema';
import { fireNotification } from '../server-notify';
import { protocolParticipant } from './queries';
import { protocolEventInput, publishProtocolInput, saveProtocolNoteInput } from './schema';
import type { ProtocolSnapshot } from './schema';
import {
  assertProtocolDraftEditor,
  assertProtocolManager,
  ensureProtocol,
  getProtocolAccess,
  lockProtocol,
  parseProtocolText,
  readProtocolDocument,
  writeProtocolSection,
} from './storage.server';
import { rebaseProtocolSectionSuggestions } from './workflow.server';

function assertDirectNoteContent(nodes: readonly unknown[]) {
  for (const node of nodes) {
    if (!node || typeof node !== 'object') continue;
    const { type, children } = node as { type?: string; children?: unknown[] };
    if (
      (typeof type === 'string' && type.startsWith('protocol-')) ||
      Object.keys(node).some(
        key =>
          key === 'structureProtected' ||
          key === 'agendaItemId' ||
          key === 'suggestion' ||
          key.startsWith('suggestion_') ||
          key === 'comment' ||
          key.startsWith('comment_')
      )
    )
      throwAppError('validation_failed');
    if (Array.isArray(children)) assertDirectNoteContent(children);
  }
}

export { assertProtocolManager } from './storage.server';

export const eventProtocolServerMutators = {
  createDraft: defineMutator(protocolEventInput, async ({ tx, ctx, args }) => {
    await assertProtocolDraftEditor(tx, ctx, args.eventId);
    await ensureProtocol(tx, args.eventId);
  }),

  saveNote: defineMutator(saveProtocolNoteInput, async ({ tx, ctx, args }) => {
    const { eventId, agendaItemId, revision } = args;
    await assertProtocolDraftEditor(tx, ctx, eventId);
    const item = await tx.run(
      zql.agenda_item.where('id', agendaItemId).where('event_id', eventId).one()
    );
    if (!item) throwAppError('resource_not_found');

    await ensureProtocol(tx, eventId);
    const draft = await lockProtocol(tx, eventId);
    const { manager, minutes } = await getProtocolAccess(tx, ctx, eventId);
    const draftEdit = draft.phase === 'draft' && (manager || minutes);
    const liveEdit = draft.phase === 'suggestions' && minutes;
    if (!draftEdit && !liveEdit) throwAppError('permission_denied');
    const { sections } = await readProtocolDocument(tx, draft.document_id);
    const section = sections.find(row => row.agendaItemId === agendaItemId);
    const currentRevision = section?.revision ?? 0;
    if (
      args.sectionRevision === undefined
        ? liveEdit || draft.draft_revision !== revision
        : args.sectionRevision !== currentRevision
    )
      throwAppError('event_protocol_stale');
    const content = parseProtocolText(args.content);
    assertDirectNoteContent(content);
    const marked = liveEdit
      ? await rebaseProtocolSectionSuggestions(tx, draft, section, agendaItemId, content)
      : undefined;
    await writeProtocolSection(tx, draft, item, currentRevision, content, marked);
  }),

  publish: defineMutator(publishProtocolInput, async ({ tx, ctx, args }) => {
    const { eventId, requestId, previewHash } = args;
    await assertProtocolManager(tx, ctx, eventId);
    const draft = await lockProtocol(tx, eventId);
    const versions = zql.event_protocol_version.where('event_id', eventId);
    if (await tx.run(versions.where('request_id', requestId).one())) return;
    if (draft.phase !== 'approved') throwAppError('action_blocked');

    const sql = sqlTransaction(tx);
    const [approved] = await rows<{
      id: string;
      snapshot: ProtocolSnapshot;
      snapshot_hash: string;
    }>(
      sql,
      'SELECT id, snapshot, snapshot_hash FROM public.event_protocol_round ' +
        "WHERE event_id = $1 AND entry_id IS NULL AND result = 'passed' AND published_version IS NULL " +
        'ORDER BY opened_at DESC, id DESC LIMIT 1',
      [eventId]
    );
    if (!approved || approved.snapshot_hash !== previewHash) throwAppError('event_protocol_stale');
    const latest = await tx.run(versions.orderBy('version', 'desc').one());
    const version = (latest?.version ?? 0) + 1;
    const author = await tx.run(zql.user.where('id', ctx.userID).one());
    await tx.mutate.event_protocol_version.insert({
      event_id: eventId,
      version,
      request_id: requestId,
      published_at: Date.now(),
      published_by_id: ctx.userID,
      published_by_name:
        [author?.first_name, author?.last_name].filter(Boolean).join(' ') || author?.handle || null,
      content_hash: previewHash,
      content: approved.snapshot,
    });
    await sql.query('UPDATE public.event_protocol_round SET published_version = $2 WHERE id = $1', [
      approved.id,
      version,
    ]);
    await tx.mutate.event_protocol.update({
      event_id: eventId,
      phase: 'draft',
      workflow_revision: draft.workflow_revision + 1,
    });
    const eventQuery = zql.event.where('id', eventId);
    const event = await tx.run(
      eventQuery
        .related('participants', q =>
          q.where('status', 'IN', ['active', 'confirmed', 'member', 'admin'])
        )
        .one()
    );
    if (!event) return;
    const recipients = await Promise.all(
      [...new Set(event.participants.map(row => row.user_id))]
        .filter((id): id is string => Boolean(id && id !== ctx.userID))
        .map(async id => ({
          id,
          visible: await tx.run(protocolParticipant(eventQuery, id).one()),
        }))
    );
    void afterCommit(`event-protocol-published:${eventId}:${version}`, async () => {
      const params = { senderId: ctx.userID, eventId, eventTitle: event.title ?? 'Event' };
      await fireNotification('notifyEventProtocolPublished', params);
      await Promise.all(
        recipients
          .filter(row => row.visible)
          .map(({ id }) =>
            fireNotification('notifyEventProtocolPublished', { ...params, recipientUserId: id })
          )
      );
    });
  }),
};
