import { throwAppError } from '@/features/shared/errors';
import { filterDocumentToSuggestions } from '@/features/change-requests/logic/filterDocumentToSingleSuggestion';
import { createChangeRequestDiffSnapshot } from '@/features/change-requests/utils/suggestion-extraction';
import { isDeepStrictEqual } from 'node:util';
import { computeVoteResult } from '@/features/vote-cast/logic/computeVoteResults';
import type { Value } from 'platejs';
import { rows, sqlTransaction } from '@/server/transaction';
import { eligibleEventUsers } from '../ballot-eligibility';
import type { ZeroContext } from '../context';
import { collectSuggestionIds } from '../documents/shared-mutators';
import { zql } from '../schema';
import { requireRecentVotingPasswordVerification } from '../server-helpers';
import type { MutableJSONValue } from '../shared/helpers';
import {
  applyProtocolTextChange,
  cleanProtocolMarks,
  integrateProtocolMark,
  protocolPlateBody,
  protocolTextChange,
  resolveProtocolMark,
  validProtocolMark,
  verifiedProtocolMarkup,
  type ProtocolTextChange,
} from './change.server';
import {
  checkpointProtocol,
  manageProtocolVersion,
  protocolThread,
  saveProtocolDiscussion,
  type ProtocolEntry as Entry,
} from './editor.server';
import type {
  ProtocolChoice,
  ProtocolSnapshot,
  ProtocolSuggestionDraft,
  ProtocolWorkflowInput,
} from './schema';
import { buildProtocolSnapshot, protocolSnapshotHash } from './snapshot.server';
import {
  getProtocolAccess,
  lockProtocol,
  parseProtocolText,
  protocolSectionText,
  readProtocolDocument,
  writeProtocolMarks,
  writeProtocolSection,
  type ProtocolDraft,
  type ProtocolSection,
  type ProtocolTransaction,
} from './storage.server';

interface Round {
  id: string;
  entry_id: string | null;
  snapshot: ProtocolSnapshot | null;
  snapshot_hash: string | null;
  closed_at: Date | null;
  result: 'passed' | 'rejected' | 'tie' | 'obsolete' | null;
  offline_limit: number;
  offline_yes: number;
  offline_no: number;
  offline_abstain: number;
}

async function pendingSuggestions(tx: ProtocolTransaction, eventId: string, agendaItemId: string) {
  return rows<Entry>(
    sqlTransaction(tx),
    `SELECT * FROM public.event_protocol_entry
     WHERE event_id = $1 AND agenda_item_id = $2 AND kind = 'suggestion' AND state = 'pending'
     ORDER BY created_at, id`,
    [eventId, agendaItemId]
  );
}

function recoverProtocolMarks(current: Value, entries: Entry[], activeId?: string | null) {
  const active = entries.find(entry => entry.id === activeId);
  const ordered = active ? [active, ...entries.filter(entry => entry !== active)] : entries;
  for (const entry of ordered) {
    const markup = (entry.content as ProtocolTextChange).markup as Value | undefined;
    const { nativeId } = protocolThread(entry);
    if (markup && validProtocolMark(markup, nativeId, entry.author_id))
      current = integrateProtocolMark(current, markup, nativeId) ?? current;
  }
  return current;
}

function sectionMarks(
  section: ProtocolSection | undefined,
  agendaItemId: string,
  entries: Entry[],
  activeId?: string | null
) {
  if (section?.markedChildren)
    return filterDocumentToSuggestions(
      section.markedChildren as Value,
      new Set(entries.map(entry => protocolThread(entry).nativeId))
    );
  return recoverProtocolMarks(
    protocolPlateBody(section?.children ?? [], agendaItemId),
    entries,
    activeId
  );
}

export async function rebaseProtocolSectionSuggestions(
  tx: ProtocolTransaction,
  draft: ProtocolDraft,
  section: ProtocolSection | undefined,
  agendaItemId: string,
  edited: MutableJSONValue[]
) {
  const pending = await pendingSuggestions(tx, draft.event_id, agendaItemId);
  const sql = sqlTransaction(tx);
  const [active] = await rows<{ id: string; entry_id: string }>(
    sql,
    `SELECT ballot.id, ballot.entry_id FROM public.event_protocol_round ballot
     JOIN public.event_protocol_entry entry ON entry.id = ballot.entry_id
     WHERE ballot.event_id = $1 AND entry.agenda_item_id = $2 AND ballot.closed_at IS NULL`,
    [draft.event_id, agendaItemId]
  );
  const previous = sectionMarks(section, agendaItemId, pending, active?.entry_id);
  const previousIds = collectSuggestionIds(previous);
  let marked = protocolPlateBody(edited, agendaItemId);
  const ordered = active
    ? [
        ...pending.filter(entry => entry.id === active.entry_id),
        ...pending.filter(entry => entry.id !== active.entry_id),
      ]
    : pending;
  for (const entry of ordered) {
    const { nativeId } = protocolThread(entry);
    if (previousIds.has(nativeId)) {
      const isolated = filterDocumentToSuggestions(previous, new Set([nativeId]));
      const merged = integrateProtocolMark(marked, isolated, nativeId, { preserveAnchors: true });
      if (
        merged &&
        isDeepStrictEqual(
          createChangeRequestDiffSnapshot(nativeId, isolated),
          createChangeRequestDiffSnapshot(nativeId, merged)
        )
      ) {
        marked = merged;
        continue;
      }
    } else if (
      active?.entry_id === entry.id &&
      applyProtocolTextChange(edited, entry.content as ProtocolTextChange)
    ) {
      // Older open ballots can still use their original, unaltered text range.
      continue;
    }

    if (active?.entry_id === entry.id) {
      await sql.query(
        "UPDATE public.event_protocol_round SET result = 'obsolete', closed_at = now() WHERE id = $1",
        [active.id]
      );
    }
  }
  return marked as MutableJSONValue[];
}

function completedSpeakerSnapshot(snapshot: ProtocolSnapshot): ProtocolSnapshot {
  return {
    ...snapshot,
    items: snapshot.items.map(item => ({
      ...item,
      speakers: item.speakers?.filter(speaker => speaker.completed),
    })),
  };
}

const draftFields = `native_id AS "nativeId", agenda_item_id AS "agendaItemId",
  section_revision AS "sectionRevision", markup, title, updated_at_ms::float8 AS "updatedAt"`;

async function findSubmittedSuggestion(tx: ProtocolTransaction, eventId: string, nativeId: string) {
  const [submitted] = await rows<{ id: string; author_id: string | null; agenda_item_id: string }>(
    sqlTransaction(tx),
    `SELECT id, author_id, agenda_item_id FROM public.event_protocol_entry
     WHERE event_id = $1 AND kind = 'suggestion' AND content->'thread'->>'nativeId' = $2`,
    [eventId, nativeId]
  );
  return submitted;
}

export async function writeProtocolSuggestionDraft(
  tx: ProtocolTransaction,
  ctx: ZeroContext,
  eventId: string,
  draft: ProtocolSuggestionDraft
) {
  await getProtocolAccess(tx, ctx, eventId);
  const protocol = await lockProtocol(tx, eventId);
  const sql = sqlTransaction(tx);
  const existing = await findSubmittedSuggestion(tx, eventId, draft.nativeId);
  if (existing) {
    if (existing.author_id !== ctx.userID || existing.agenda_item_id !== draft.agendaItemId)
      throwAppError('permission_denied');
    return null;
  }
  if (protocol.phase !== 'suggestions') throwAppError('action_blocked');
  const item = await tx.run(
    zql.agenda_item.where('id', draft.agendaItemId).where('event_id', eventId).one()
  );
  if (!item) throwAppError('resource_not_found');
  if (draft.markup !== null) {
    const ids = collectSuggestionIds(parseProtocolText(draft.markup));
    if (ids.size !== 1 || !ids.has(draft.nativeId)) throwAppError('validation_failed');
  }
  await sql.query(
    `INSERT INTO public.event_protocol_suggestion_draft AS saved
     (event_id, author_id, native_id, agenda_item_id, section_revision, markup, title, updated_at_ms)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (event_id, author_id, native_id) DO UPDATE
     SET section_revision = EXCLUDED.section_revision, markup = EXCLUDED.markup,
         title = EXCLUDED.title, updated_at_ms = EXCLUDED.updated_at_ms
     WHERE saved.agenda_item_id = EXCLUDED.agenda_item_id AND saved.updated_at_ms < EXCLUDED.updated_at_ms`,
    [
      eventId,
      ctx.userID,
      draft.nativeId,
      item.id,
      draft.sectionRevision,
      draft.markup,
      draft.title ?? null,
      draft.updatedAt,
    ]
  );
  const [saved] = await rows<ProtocolSuggestionDraft>(
    sql,
    `SELECT ${draftFields} FROM public.event_protocol_suggestion_draft
     WHERE event_id = $1 AND author_id = $2 AND native_id = $3`,
    [eventId, ctx.userID, draft.nativeId]
  );
  if (!saved || saved.agendaItemId !== item.id) throwAppError('resource_not_found');
  return saved;
}

export async function readProtocolWorkspace(
  tx: ProtocolTransaction,
  ctx: ZeroContext,
  eventId: string
) {
  const { manager, minutes } = await getProtocolAccess(tx, ctx, eventId);
  const draft = await tx.run(zql.event_protocol.where('event_id', eventId).one());
  if (!draft || (draft.phase === 'draft' && !manager && !minutes)) return null;

  const locked = draft.phase === 'final_vote' || draft.phase === 'approved';
  const sql = sqlTransaction(tx);
  const [live, document, entries, versions, rounds, suggestionDrafts] = await Promise.all([
    buildProtocolSnapshot(tx, eventId, true),
    readProtocolDocument(tx, draft.document_id),
    rows<Entry>(
      sql,
      'SELECT id, agenda_item_id, author_id, author_name, kind, content, base_section_revision, state, created_at ' +
        'FROM public.event_protocol_entry WHERE event_id = $1 ORDER BY created_at, id',
      [eventId]
    ),
    manager
      ? rows<{
          id: string;
          version_number: number;
          change_summary: string | null;
          created_at: Date;
          first_name: string | null;
          last_name: string | null;
        }>(
          sql,
          `SELECT v.id, v.version_number, v.change_summary, v.created_at, u.first_name, u.last_name
       FROM public.document_version v LEFT JOIN public."user" u ON u.id = v.author_id
       WHERE v.document_id = $1 ORDER BY v.version_number DESC`,
          [draft.document_id]
        )
      : [],
    rows<Round>(
      sql,
      'SELECT * FROM public.event_protocol_round WHERE event_id = $1 AND published_version IS NULL ' +
        'AND (NOT $2::boolean OR entry_id IS NULL) ' +
        'ORDER BY (closed_at IS NULL) DESC, opened_at DESC, id DESC LIMIT 1',
      [eventId, locked]
    ),
    draft.phase === 'suggestions'
      ? rows<ProtocolSuggestionDraft>(
          sql,
          `SELECT ${draftFields} FROM public.event_protocol_suggestion_draft saved
       WHERE event_id = $1 AND author_id = $2 AND EXISTS
         (SELECT 1 FROM public.agenda_item item WHERE item.id = saved.agenda_item_id AND item.event_id = saved.event_id)`,
          [eventId, ctx.userID]
        )
      : [],
  ]);
  const activeItems = new Set(live.items.map(item => item.id));
  const round = rounds[0];
  const suggestionsByItem = new Map<string, Entry[]>();
  for (const entry of entries) {
    if (entry.kind !== 'suggestion' || entry.state !== 'pending') continue;
    const list = suggestionsByItem.get(entry.agenda_item_id) ?? [];
    list.push(entry);
    suggestionsByItem.set(entry.agenda_item_id, list);
  }
  const sectionSuggestions = Object.fromEntries(
    draft.phase === 'suggestions'
      ? [...activeItems].flatMap(agendaItemId => {
          const pending = suggestionsByItem.get(agendaItemId) ?? [];
          const section = document.sections.find(row => row.agendaItemId === agendaItemId);
          if (!pending.length && !section?.suggestionRevision) return [];
          const value = sectionMarks(
            section,
            agendaItemId,
            pending,
            round?.closed_at ? null : round?.entry_id
          );
          return [
            [
              agendaItemId,
              {
                value: value as MutableJSONValue[],
                revision: section?.suggestionRevision ?? 0,
              },
            ] as const,
          ];
        })
      : []
  );
  const visibleMarkIds = new Map(
    Object.entries(sectionSuggestions).map(([id, section]) => [
      id,
      collectSuggestionIds(section.value),
    ])
  );
  const roundEntry = entries.find(entry => entry.id === round?.entry_id);
  const orphanedRound = !!roundEntry && !activeItems.has(roundEntry.agenda_item_id);
  const voters =
    round && !round.closed_at && !orphanedRound
      ? await rows<{ channel: string; choice: ProtocolChoice | null }>(
          sql,
          'SELECT channel, choice FROM public.event_protocol_voter WHERE round_id = $1 AND user_id = $2',
          [round.id, ctx.userID]
        )
      : [];
  const candidate = completedSpeakerSnapshot(live);
  return {
    manager,
    canEditText:
      (draft.phase === 'draft' && (manager || minutes)) ||
      (draft.phase === 'suggestions' && minutes),
    documentId: draft.document_id,
    versions: versions.map(({ first_name, last_name, created_at, ...version }) => ({
      ...version,
      created_at: created_at.getTime(),
      author: { first_name, last_name },
    })),
    phase: draft.phase,
    revision: draft.draft_revision,
    hash: protocolSnapshotHash(candidate),
    live,
    suggestionDrafts,
    sectionSuggestions,
    frozen: locked ? (round?.snapshot ?? null) : null,
    frozenHash: locked ? (round?.snapshot_hash ?? null) : null,
    sectionRevisions: Object.fromEntries(
      document.sections.map(section => [section.agendaItemId, section.revision])
    ),
    archived: manager
      ? document.sections
          .filter(section => !activeItems.has(section.agendaItemId))
          .map(protocolSectionText)
      : [],
    entries: entries
      .filter(entry => manager || activeItems.has(entry.agenda_item_id))
      .map(row => {
        const { author_id, content, created_at, ...entry } = row;
        const change = entry.kind === 'suggestion' ? (content as ProtocolTextChange) : null;
        const thread = protocolThread(row);
        return {
          ...entry,
          authorId: author_id,
          createdAt: created_at.getTime(),
          thread,
          change: change && {
            before: change.before,
            after: change.after,
            left: change.left,
            right: change.right,
          },
          content: change ? change.after : content,
          markup: change?.markup ?? null,
          canApply: !!visibleMarkIds.get(entry.agenda_item_id)?.has(thread.nativeId),
          state:
            entry.state === 'pending' && !activeItems.has(entry.agenda_item_id)
              ? ('obsolete' as const)
              : entry.state,
          isAuthor: author_id === ctx.userID,
        };
      }),
    round:
      round && !orphanedRound
        ? {
            id: round.id,
            entryId: round.entry_id,
            open: !round.closed_at,
            result: round.result,
            canVote: voters[0]?.channel === 'online' && !voters[0].choice,
            hasVoted: !!voters[0]?.choice,
            offlineLimit: manager ? round.offline_limit : 0,
            offlineTally: manager
              ? { yes: round.offline_yes, no: round.offline_no, abstain: round.offline_abstain }
              : null,
          }
        : null,
  };
}

async function expireRemovedSuggestions(tx: ProtocolTransaction, eventId: string) {
  await sqlTransaction(tx).query(
    `WITH removed AS (
       UPDATE public.event_protocol_entry entry SET state = 'obsolete'
       WHERE entry.event_id = $1 AND entry.state = 'pending'
       AND NOT EXISTS (SELECT 1 FROM public.agenda_item item WHERE item.event_id = $1 AND item.id = entry.agenda_item_id)
       RETURNING id
     )
     UPDATE public.event_protocol_round SET result = 'obsolete', closed_at = now()
     WHERE closed_at IS NULL AND entry_id IN (SELECT id FROM removed)`,
    [eventId]
  );
}

export async function performProtocolAction(
  tx: ProtocolTransaction,
  ctx: ZeroContext,
  args: ProtocolWorkflowInput
) {
  const { event, manager } = await getProtocolAccess(tx, ctx, args.eventId);
  const draft = await lockProtocol(tx, event.id);
  const sql = sqlTransaction(tx);
  const suggestions = draft.phase === 'suggestions';
  const allowParticipant = ['comment', 'suggest', 'withdraw', 'cast', 'saveDiscussion'].includes(
    args.action
  );
  if (!manager && (!allowParticipant || draft.phase === 'draft'))
    throwAppError('permission_denied');
  if (args.action === 'suggest') {
    const existing = await findSubmittedSuggestion(tx, event.id, args.nativeId);
    if (existing) {
      if (existing.author_id !== ctx.userID || existing.agenda_item_id !== args.agendaItemId)
        throwAppError('permission_denied');
      return;
    }
  }
  await expireRemovedSuggestions(tx, event.id);

  const [round] = await rows<Round>(
    sql,
    'SELECT * FROM public.event_protocol_round WHERE event_id = $1 AND closed_at IS NULL',
    [event.id]
  );
  let phase = draft.phase;

  switch (args.action) {
    case 'saveDiscussion': {
      if (!suggestions && phase !== 'draft') throwAppError('action_blocked');
      await saveProtocolDiscussion(tx, ctx, args, manager);
      break;
    }
    case 'saveVersion':
    case 'renameVersion':
    case 'restoreVersion':
      await manageProtocolVersion(tx, draft, ctx, args);
      break;
    case 'beginSuggestions': {
      if (phase !== 'draft') throwAppError('action_blocked');
      phase = 'suggestions';
      break;
    }
    case 'comment':
    case 'suggest': {
      if (!suggestions) throwAppError('action_blocked');
      const item = await tx.run(
        zql.agenda_item.where('id', args.agendaItemId).where('event_id', event.id).one()
      );
      if (!item) throwAppError('resource_not_found');
      const user = await tx.run(zql.user.where('id', ctx.userID).one());
      const name =
        [user?.first_name, user?.last_name].filter(Boolean).join(' ') || user?.handle || null;
      let content: MutableJSONValue = args.content;
      if (args.action === 'suggest') {
        const document = await readProtocolDocument(tx, draft.document_id);
        const section = document.sections.find(entry => entry.agendaItemId === item.id);
        if (
          (section?.revision ?? 0) !== args.sectionRevision ||
          (section?.suggestionRevision ?? 0) !== args.suggestionRevision
        )
          throwAppError('event_protocol_stale');
        const base = section?.children ?? [];
        const proposed = parseProtocolText(args.content);
        const change = protocolTextChange(base, proposed);
        if (!change) throwAppError('validation_failed');
        const markup = verifiedProtocolMarkup(base, proposed, parseProtocolText(args.markup));
        if (!markup || !validProtocolMark(markup as Value, args.nativeId, ctx.userID))
          throwAppError('validation_failed');
        const pending = await pendingSuggestions(tx, event.id, item.id);
        const value = sectionMarks(section, item.id, pending, round?.entry_id);
        const merged = integrateProtocolMark(value, markup as Value, args.nativeId);
        if (!merged) throwAppError('event_protocol_stale');
        await writeProtocolMarks(tx, draft, document, item, merged as MutableJSONValue[]);
        change.markup = markup;
        change.thread = {
          nativeId: args.nativeId,
          title: args.title,
          anchors: [],
          resolved: false,
          replies: [],
        };
        content = change;
      }
      await sql.query(
        `INSERT INTO public.event_protocol_entry
         (id, event_id, agenda_item_id, author_id, author_name, kind, content, base_section_revision, state)
         VALUES ($1, $2, $3, $4, $5, $6, $7::text::jsonb, $8, $9)`,
        [
          crypto.randomUUID(),
          event.id,
          item.id,
          ctx.userID,
          name,
          args.action === 'suggest' ? 'suggestion' : 'comment',
          JSON.stringify(content),
          args.action === 'suggest' ? args.sectionRevision : null,
          args.action === 'suggest' ? 'pending' : null,
        ]
      );
      if (args.action === 'suggest') {
        await sql.query(
          `DELETE FROM public.event_protocol_suggestion_draft
          WHERE event_id = $1 AND author_id = $2 AND agenda_item_id = $3 AND native_id = $4`,
          [event.id, ctx.userID, item.id, args.nativeId]
        );
      }
      break;
    }
    case 'withdraw':
    case 'startProposalVote': {
      if (!suggestions) throwAppError('action_blocked');
      const [entry] = await rows<Entry>(
        sql,
        "SELECT * FROM public.event_protocol_entry WHERE id = $1 AND event_id = $2 AND state = 'pending'",
        [args.entryId, event.id]
      );
      if (!entry || (args.action === 'withdraw' && !manager && entry.author_id !== ctx.userID)) {
        throwAppError('resource_not_found');
      }
      const item = await tx.run(
        zql.agenda_item.where('id', entry.agenda_item_id).where('event_id', event.id).one()
      );
      if (!item) throwAppError('resource_not_found');
      const document = await readProtocolDocument(tx, draft.document_id);
      const section = document.sections.find(row => row.agendaItemId === item.id);
      const pending = await pendingSuggestions(tx, event.id, item.id);
      const nativeId = protocolThread(entry).nativeId;
      const value = sectionMarks(section, item.id, pending, round?.entry_id);
      const marked = collectSuggestionIds(value).has(nativeId);
      if (args.action === 'withdraw') {
        if (round?.entry_id === entry.id) throwAppError('action_blocked');
        await sql.query(
          "UPDATE public.event_protocol_entry SET state = 'withdrawn' WHERE id = $1",
          [entry.id]
        );
        if (marked)
          await writeProtocolMarks(
            tx,
            draft,
            document,
            item,
            resolveProtocolMark(value, nativeId, false) as MutableJSONValue[]
          );
      } else {
        if (round) throwAppError('action_blocked');
        if (!marked) throwAppError('event_protocol_stale');
        if (!section?.markedChildren)
          await writeProtocolMarks(tx, draft, document, item, value as MutableJSONValue[]);
        await openRound(tx, event, entry.id, null);
      }
      break;
    }
    case 'submitFinal': {
      if (!suggestions || round) throwAppError('action_blocked');
      const pending = await rows(
        sql,
        "SELECT id FROM public.event_protocol_entry WHERE event_id = $1 AND state = 'pending' LIMIT 1",
        [event.id]
      );
      if (pending.length) throwAppError('action_blocked');
      const snapshot = await buildProtocolSnapshot(tx, event.id);
      if (
        args.revision !== draft.draft_revision ||
        args.previewHash !== protocolSnapshotHash(snapshot)
      ) {
        throwAppError('event_protocol_stale');
      }
      const versionId = await checkpointProtocol(tx, draft, ctx.userID);
      await openRound(tx, event, null, { id: versionId, snapshot });
      phase = 'final_vote';
      break;
    }
    case 'cast':
    case 'offlineTally':
    case 'close': {
      if (!round || round.id !== args.roundId) throwAppError('action_blocked');
      if (args.action === 'cast') {
        await requireRecentVotingPasswordVerification(tx, ctx.userID);
        const saved = await rows(
          sql,
          `UPDATE public.event_protocol_voter SET choice = $3
           WHERE round_id = $1 AND user_id = $2 AND channel = 'online' AND choice IS NULL RETURNING user_id`,
          [round.id, ctx.userID, args.choice]
        );
        if (!saved.length) throwAppError('permission_denied');
      } else if (args.action === 'offlineTally') {
        if (args.yes + args.no + args.abstain > round.offline_limit)
          throwAppError('validation_failed');
        await sql.query(
          'UPDATE public.event_protocol_round SET offline_yes = $2, offline_no = $3, offline_abstain = $4 WHERE id = $1',
          [round.id, args.yes, args.no, args.abstain]
        );
      } else {
        phase = await closeRound(tx, draft, round);
      }
      break;
    }
  }
  await tx.mutate.event_protocol.update({
    event_id: event.id,
    phase,
    workflow_revision: draft.workflow_revision + 1,
  });
}

async function openRound(
  tx: ProtocolTransaction,
  event: Parameters<typeof eligibleEventUsers>[1],
  entryId: string | null,
  version: { id: string; snapshot: ProtocolSnapshot } | null
) {
  const sql = sqlTransaction(tx);
  const electorate = await eligibleEventUsers(tx, event);
  const roundId = crypto.randomUUID();
  await sql.query(
    `INSERT INTO public.event_protocol_round
     (id, event_id, entry_id, document_version_id, snapshot, snapshot_hash, offline_limit)
     VALUES ($1, $2, $3, $4, $5::text::jsonb, $6, $7)`,
    [
      roundId,
      event.id,
      entryId,
      version?.id ?? null,
      version ? JSON.stringify(version.snapshot) : null,
      version ? protocolSnapshotHash(version.snapshot) : null,
      electorate.offlineElectorateSize,
    ]
  );
  await sql.query(
    `INSERT INTO public.event_protocol_voter (round_id, user_id, channel)
     SELECT $1, voter."userId", voter."participationChannel"
     FROM jsonb_to_recordset($2::text::jsonb) AS voter("userId" uuid, "participationChannel" text)`,
    [roundId, JSON.stringify(electorate.users)]
  );
}

async function closeRound(tx: ProtocolTransaction, draft: ProtocolDraft, round: Round) {
  const sql = sqlTransaction(tx);
  const [counts] = await rows<{ yes: number; no: number }>(
    sql,
    `SELECT count(*) FILTER (WHERE choice = 'yes')::int AS yes,
      count(*) FILTER (WHERE choice = 'no')::int AS no
     FROM public.event_protocol_voter WHERE round_id = $1`,
    [round.id]
  );
  const yes = (counts?.yes ?? 0) + round.offline_yes;
  const no = (counts?.no ?? 0) + round.offline_no;
  let result: NonNullable<Round['result']> = computeVoteResult(yes, no, yes + no, 'simple');
  if (round.entry_id) {
    const [entry] = await rows<Entry>(
      sql,
      'SELECT * FROM public.event_protocol_entry WHERE id = $1',
      [round.entry_id]
    );
    if (!entry) throwAppError('resource_not_found');
    const item = await tx.run(
      zql.agenda_item.where('id', entry.agenda_item_id).where('event_id', draft.event_id).one()
    );
    if (!item) result = 'obsolete';
    else {
      const document = await readProtocolDocument(tx, draft.document_id);
      const section = document.sections.find(row => row.agendaItemId === item.id);
      const pending = await pendingSuggestions(tx, draft.event_id, item.id);
      const value = sectionMarks(section, item.id, pending, entry.id);
      const nativeId = protocolThread(entry).nativeId;
      if (collectSuggestionIds(value).has(nativeId)) {
        const resolved = resolveProtocolMark(value, nativeId, result === 'passed');
        if (result === 'passed')
          await writeProtocolSection(
            tx,
            draft,
            item,
            section?.revision ?? 0,
            cleanProtocolMarks(resolved),
            resolved as MutableJSONValue[]
          );
        else await writeProtocolMarks(tx, draft, document, item, resolved as MutableJSONValue[]);
      } else if (result === 'passed') {
        // A ballot opened before native marks were persisted keeps its submitted change.
        const accepted = applyProtocolTextChange(
          section?.children ?? [],
          entry.content as ProtocolTextChange
        );
        if (!accepted) result = 'obsolete';
        else {
          const remaining = pending.filter(
            other =>
              other.id !== entry.id &&
              collectSuggestionIds(value).has(protocolThread(other).nativeId)
          );
          const reanchored = recoverProtocolMarks(protocolPlateBody(accepted, item.id), remaining);
          await writeProtocolSection(
            tx,
            draft,
            item,
            section?.revision ?? 0,
            accepted,
            reanchored as MutableJSONValue[]
          );
        }
      }
    }
    await sql.query('UPDATE public.event_protocol_entry SET state = $2 WHERE id = $1', [
      entry.id,
      result === 'passed' ? 'accepted' : result === 'obsolete' ? 'obsolete' : 'rejected',
    ]);
  }
  await sql.query(
    'UPDATE public.event_protocol_round SET result = $2, closed_at = now() WHERE id = $1',
    [round.id, result]
  );
  return round.entry_id ? 'suggestions' : result === 'passed' ? 'approved' : 'draft';
}
