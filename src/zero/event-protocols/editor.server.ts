import { isDeepStrictEqual } from 'node:util';
import { throwAppError } from '@/features/shared/errors';
import { rows, sqlTransaction } from '@/server/transaction';
import type { ZeroContext } from '../context';
import type { MutableJSONValue } from '../shared/helpers';
import { collectSuggestionIds } from '../documents/shared-mutators';
import { zql } from '../schema';
import type { ProtocolTextChange } from './change.server';
import type { ProtocolThread, ProtocolWorkflowInput } from './schema';
import {
  parseProtocolText,
  protocolSectionText,
  readProtocolDocument,
  writeProtocolSections,
  type ProtocolDraft,
  type ProtocolSection,
  type ProtocolTransaction,
} from './storage.server';

export interface ProtocolEntry {
  id: string;
  agenda_item_id: string;
  author_id: string | null;
  author_name: string | null;
  kind: 'comment' | 'suggestion';
  content: MutableJSONValue;
  base_section_revision: number | null;
  state: 'pending' | 'accepted' | 'rejected' | 'withdrawn' | 'obsolete' | null;
  created_at: Date;
}

export function protocolThread(entry: ProtocolEntry): ProtocolThread {
  const { content, id } = entry;
  if (entry.kind === 'suggestion') {
    const change = content as ProtocolTextChange;
    return (
      change.thread ?? {
        nativeId: [...collectSuggestionIds(change.markup)][0] ?? id,
        resolved: false,
        anchors: [],
        replies: [],
      }
    );
  }
  if (typeof content !== 'string') return content as ProtocolThread;
  return {
    nativeId: id,
    resolved: false,
    anchors: [],
    replies: [
      {
        id,
        content,
        name: entry.author_name,
        userId: entry.author_id ?? '',
        createdAt: entry.created_at.getTime(),
        edited: false,
      },
    ],
  };
}

export async function saveProtocolDiscussion(
  tx: ProtocolTransaction,
  ctx: ZeroContext,
  args: Extract<ProtocolWorkflowInput, { action: 'saveDiscussion' }>,
  manager: boolean
) {
  const sql = sqlTransaction(tx);
  const [entry] = await rows<ProtocolEntry>(
    sql,
    `SELECT * FROM public.event_protocol_entry WHERE event_id = $1 AND agenda_item_id = $2
     AND (id = $3 OR (kind = 'comment' AND content->>'nativeId' = $4))`,
    [args.eventId, args.agendaItemId, args.entryId ?? null, args.nativeId]
  );
  if (args.entryId && !entry) throwAppError('resource_not_found');
  const item = await tx.run(
    zql.agenda_item.where('id', args.agendaItemId).where('event_id', args.eventId).one()
  );
  if (!item) throwAppError('resource_not_found');
  const user = await tx.run(zql.user.where('id', ctx.userID).one());
  const name =
    [user?.first_name, user?.last_name].filter(Boolean).join(' ') || user?.handle || null;
  const thread: ProtocolThread = entry
    ? protocolThread(entry)
    : {
        nativeId: args.nativeId,
        resolved: false,
        anchors: args.anchors,
        replies: [],
      };
  const replies = new Map(thread.replies.map(reply => [reply.id, reply]));
  for (const id of args.removedReplyIds) {
    if (replies.get(id)?.userId === ctx.userID) replies.delete(id);
  }
  for (const reply of args.replies) {
    const previous = replies.get(reply.id);
    if (previous && previous.userId !== ctx.userID) throwAppError('permission_denied');
    const content = JSON.stringify(parseProtocolText(reply.content));
    replies.set(reply.id, {
      ...reply,
      content,
      userId: ctx.userID,
      name,
      createdAt: previous?.createdAt ?? Date.now(),
      edited: !!previous,
    });
  }
  if (!entry && !replies.size) throwAppError('validation_failed');
  const canManage = !entry || manager || entry.author_id === ctx.userID;
  const next = {
    ...thread,
    title: canManage ? (args.title ?? thread.title) : thread.title,
    resolved: canManage ? (args.resolved ?? thread.resolved) : thread.resolved,
    replies: [...replies.values()],
  };
  const content =
    entry?.kind === 'suggestion'
      ? { ...(entry.content as ProtocolTextChange), thread: next }
      : next;
  if (entry) {
    await sql.query(
      'UPDATE public.event_protocol_entry SET content = $2::text::jsonb WHERE id = $1',
      [entry.id, JSON.stringify(content)]
    );
  } else {
    await sql.query(
      `INSERT INTO public.event_protocol_entry
      (id, event_id, agenda_item_id, author_id, author_name, kind, content)
      VALUES ($1, $2, $3, $4, $5, 'comment', $6::text::jsonb)`,
      [
        crypto.randomUUID(),
        args.eventId,
        args.agendaItemId,
        ctx.userID,
        name,
        JSON.stringify(content),
      ]
    );
  }
}

export async function checkpointProtocol(
  tx: ProtocolTransaction,
  draft: ProtocolDraft,
  authorId: string,
  title?: string
) {
  const { sections } = await readProtocolDocument(tx, draft.document_id);
  const previous = await tx.run(
    zql.document_version
      .where('document_id', draft.document_id)
      .orderBy('version_number', 'desc')
      .one()
  );
  const id = crypto.randomUUID();
  await tx.mutate.document_version.insert({
    id,
    document_id: draft.document_id,
    version_number: (previous?.version_number ?? 0) + 1,
    content: sections.map(protocolSectionText),
    change_summary: title ?? null,
    author_id: authorId,
    created_at: Date.now(),
  });
  return id;
}

export async function manageProtocolVersion(
  tx: ProtocolTransaction,
  draft: ProtocolDraft,
  ctx: ZeroContext,
  args: Extract<
    ProtocolWorkflowInput,
    { action: 'saveVersion' | 'renameVersion' | 'restoreVersion' }
  >
) {
  if (draft.phase !== 'draft') throwAppError('action_blocked');
  if ('revision' in args && args.revision !== draft.draft_revision)
    throwAppError('event_protocol_stale');
  if (args.action === 'saveVersion') {
    await checkpointProtocol(tx, draft, ctx.userID, args.title);
    return;
  }
  const version = await tx.run(
    zql.document_version.where('document_id', draft.document_id).where('id', args.versionId).one()
  );
  if (!version) throwAppError('resource_not_found');
  if (args.action === 'renameVersion') {
    await tx.mutate.document_version.update({ id: version.id, change_summary: args.title });
    return;
  }
  const { sections } = await readProtocolDocument(tx, draft.document_id);
  const current = new Map(sections.map(section => [section.agendaItemId, section]));
  const archived = new Map(
    (version.content as ProtocolSection[]).map(section => [section.agendaItemId, section])
  );
  const items = await tx.run(zql.agenda_item.where('event_id', draft.event_id));
  await writeProtocolSections(
    tx,
    draft,
    items.flatMap(item => {
      const restore = archived.get(item.id);
      const before = current.get(item.id);
      if (!restore || isDeepStrictEqual(restore.children, before?.children)) return [];
      return [{ item, sectionRevision: before?.revision ?? 0, children: restore.children }];
    })
  );
}
