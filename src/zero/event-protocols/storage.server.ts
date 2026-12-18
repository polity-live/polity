import type { Transaction } from '@rocicorp/zero';
import { throwAppError } from '@/features/shared/errors';
import { rows, sqlTransaction } from '@/server/transaction';
import type { ZeroContext } from '../context';
import { zql, type Schema } from '../schema';
import { descriptionPlainText, richTextDescriptionSchema } from '../shared/richTextDescription';
import type { MutableJSONValue } from '../shared/helpers';
import { eventProtocolQueries, protocolParticipant } from './queries';
import { MAX_PROTOCOL_NOTE_LENGTH } from './schema';

export type ProtocolTransaction = Transaction<Schema>;
export type ProtocolPhase = 'draft' | 'suggestions' | 'final_vote' | 'approved';

export interface ProtocolDraft {
  event_id: string;
  document_id: string;
  draft_revision: number;
  phase: ProtocolPhase;
  workflow_revision: number;
}

// oxlint-disable-next-line typescript/consistent-type-definitions -- Stored as a JSON object in document.content.
export type ProtocolSection = {
  type: 'protocol-section';
  id: string;
  agendaItemId: string;
  title?: string | null;
  revision: number;
  children: MutableJSONValue[];
  markedChildren?: MutableJSONValue[];
  suggestionRevision?: number;
};

export function protocolSectionText({
  markedChildren: _markedChildren,
  suggestionRevision: _suggestionRevision,
  ...section
}: ProtocolSection) {
  return section;
}

export async function assertProtocolManager(
  tx: ProtocolTransaction,
  ctx: ZeroContext,
  eventId: string
) {
  const event = await tx.run(eventProtocolQueries.managerAccess.fn({ args: { eventId }, ctx }));
  if (!event) throwAppError('permission_denied');
  return event;
}

export async function getProtocolAccess(
  tx: ProtocolTransaction,
  ctx: ZeroContext,
  eventId: string
) {
  const [managedEvent, minutesEvent] = await Promise.all([
    tx.run(eventProtocolQueries.managerAccess.fn({ args: { eventId }, ctx })),
    tx.run(eventProtocolQueries.minutesAccess.fn({ args: { eventId }, ctx })),
  ]);
  const event =
    managedEvent ??
    minutesEvent ??
    (await tx.run(protocolParticipant(zql.event, ctx.userID).where('id', eventId).one()));
  if (!event) throwAppError('permission_denied');
  return { event, manager: !!managedEvent, minutes: !!minutesEvent };
}

export async function assertProtocolDraftEditor(
  tx: ProtocolTransaction,
  ctx: ZeroContext,
  eventId: string
) {
  const access = await getProtocolAccess(tx, ctx, eventId);
  if (!access.manager && !access.minutes) throwAppError('permission_denied');
  return access;
}

export async function ensureProtocol(tx: ProtocolTransaction, eventId: string) {
  if (await tx.run(zql.event_protocol.where('event_id', eventId).one())) return;
  const sql = sqlTransaction(tx);
  await sql.query('SELECT id FROM public.event WHERE id = $1 FOR UPDATE', [eventId]);
  await sql.query(
    `INSERT INTO public.event_protocol (event_id)
     SELECT $1::uuid WHERE NOT EXISTS (SELECT 1 FROM public.event_protocol WHERE event_id = $1)
     ON CONFLICT (event_id) DO NOTHING`,
    [eventId]
  );
}

export async function lockProtocol(tx: ProtocolTransaction, eventId: string) {
  const [draft] = await rows<ProtocolDraft>(
    sqlTransaction(tx),
    'SELECT * FROM public.event_protocol WHERE event_id = $1 FOR UPDATE',
    [eventId]
  );
  if (!draft) throwAppError('resource_not_found');
  return draft;
}

export async function readProtocolDocument(tx: ProtocolTransaction, documentId: string) {
  const document = await tx.run(zql.document.where('id', documentId).one());
  if (!document || document.editing_mode !== 'event_protocol') throwAppError('resource_not_found');
  const sections = Array.isArray(document.content) ? (document.content as ProtocolSection[]) : [];
  return { sections, revision: document.content_revision ?? 0 };
}

export function parseProtocolText(value: string) {
  const content = richTextDescriptionSchema.parse(value);
  const plainText = descriptionPlainText(content);
  if (!Array.isArray(content) || plainText.length > MAX_PROTOCOL_NOTE_LENGTH) {
    throwAppError('validation_failed');
  }
  return plainText.trim() ||
    content.some(
      block =>
        block !== null && typeof block === 'object' && !Array.isArray(block) && block.type !== 'p'
    )
    ? content
    : [];
}

export async function writeProtocolSection(
  tx: ProtocolTransaction,
  draft: ProtocolDraft,
  item: { id: string; title?: string | null },
  sectionRevision: number,
  children: MutableJSONValue[],
  markedChildren?: MutableJSONValue[]
) {
  await writeProtocolSections(tx, draft, [{ item, sectionRevision, children, markedChildren }]);
}

export async function writeProtocolSections(
  tx: ProtocolTransaction,
  draft: ProtocolDraft,
  edits: readonly {
    item: { id: string; title?: string | null };
    sectionRevision: number;
    children: MutableJSONValue[];
    markedChildren?: MutableJSONValue[];
  }[]
) {
  if (!edits.length) return;
  const { sections, revision } = await readProtocolDocument(tx, draft.document_id);
  const existing = new Map(sections.map(section => [section.agendaItemId, section]));
  const updated = edits.map(
    ({ item, sectionRevision, children, markedChildren }): ProtocolSection => {
      const previous = existing.get(item.id);
      if ((previous?.revision ?? 0) !== sectionRevision) throwAppError('event_protocol_stale');
      const section: ProtocolSection = {
        type: 'protocol-section',
        id: `section-${item.id}`,
        agendaItemId: item.id,
        title: item.title ?? null,
        revision: sectionRevision + 1,
        children,
        ...(previous?.markedChildren || markedChildren
          ? {
              markedChildren: markedChildren ?? children,
              suggestionRevision: (previous?.suggestionRevision ?? 0) + 1,
            }
          : {}),
      };
      existing.set(item.id, section);
      return section;
    }
  );
  await writeDocument(tx, draft, revision, [...existing.values()]);
  // This projection serves the TOP editor and shares the same commit as the Plate document.
  for (const section of updated) {
    await tx.mutate.event_protocol_note.upsert({
      event_id: draft.event_id,
      agenda_item_id: section.agendaItemId,
      content: section.children,
      section_revision: section.revision,
    });
  }
  await tx.mutate.event_protocol.update({
    event_id: draft.event_id,
    draft_revision: draft.draft_revision + 1,
  });
}

export async function writeProtocolMarks(
  tx: ProtocolTransaction,
  draft: ProtocolDraft,
  document: Awaited<ReturnType<typeof readProtocolDocument>>,
  item: { id: string; title?: string | null },
  markedChildren: MutableJSONValue[]
) {
  const previous = document.sections.find(section => section.agendaItemId === item.id);
  const section: ProtocolSection = {
    type: 'protocol-section',
    id: `section-${item.id}`,
    agendaItemId: item.id,
    title: item.title ?? null,
    revision: previous?.revision ?? 0,
    children: previous?.children ?? [],
    markedChildren,
    suggestionRevision: (previous?.suggestionRevision ?? 0) + 1,
  };
  await writeDocument(tx, draft, document.revision, [
    ...document.sections.filter(row => row.agendaItemId !== item.id),
    section,
  ]);
}

async function writeDocument(
  tx: ProtocolTransaction,
  draft: ProtocolDraft,
  revision: number,
  sections: ProtocolSection[]
) {
  await tx.mutate.document.update({
    id: draft.document_id,
    content: sections.sort((a, b) => a.agendaItemId.localeCompare(b.agendaItemId)),
    content_revision: revision + 1,
    updated_at: Date.now(),
  });
}
