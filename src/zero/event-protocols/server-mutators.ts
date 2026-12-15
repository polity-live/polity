import { defineMutator } from '@rocicorp/zero';
import { throwAppError } from '@/features/shared/errors';
import { rows, sqlTransaction } from '@/server/transaction';
import { zql } from '../schema';
import { protocolEventInput, publishProtocolInput, saveProtocolNoteInput } from './schema';
import type { ProtocolSnapshot } from './schema';
import {
  assertProtocolManager,
  ensureProtocol,
  lockProtocol,
  parseProtocolText,
  readProtocolDocument,
  writeProtocolSection,
} from './storage.server';

export { assertProtocolManager } from './storage.server';

export const eventProtocolServerMutators = {
  createDraft: defineMutator(protocolEventInput, async ({ tx, ctx, args }) => {
    await assertProtocolManager(tx, ctx, args.eventId);
    await ensureProtocol(tx, args.eventId);
  }),

  saveNote: defineMutator(saveProtocolNoteInput, async ({ tx, ctx, args }) => {
    const { eventId, agendaItemId, revision } = args;
    await assertProtocolManager(tx, ctx, eventId);
    const item = await tx.run(
      zql.agenda_item.where('id', agendaItemId).where('event_id', eventId).one()
    );
    if (!item) throwAppError('resource_not_found');

    await ensureProtocol(tx, eventId);
    const draft = await lockProtocol(tx, eventId);
    if (draft.phase !== 'draft') throwAppError('permission_denied');
    let sectionRevision = args.sectionRevision;
    if (sectionRevision === undefined) {
      if (draft.draft_revision !== revision) throwAppError('event_protocol_stale');
      const { sections } = await readProtocolDocument(tx, draft.document_id);
      sectionRevision =
        sections.find(section => section.agendaItemId === agendaItemId)?.revision ?? 0;
    }
    await writeProtocolSection(tx, draft, item, sectionRevision, parseProtocolText(args.content));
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
  }),
};
