import { createRequire } from 'node:module';
import { expect, it, vi } from 'vitest';
import { zeroPostgresJS } from '@rocicorp/zero/server/adapters/postgresjs';
import postgres from 'postgres';
import {
  createZeroContext,
  executeZeroRead,
  executeZeroTransaction,
  type ZeroTransaction,
} from '@/server/zero-mutate';
import { rows, sqlTransaction } from '@/server/transaction';
import type { ZeroContext } from '@/zero/context';
import { isLocalTestDatabase } from '@/test/local-database';
import { collectSuggestionIds } from '@/zero/documents/shared-mutators';
import { schema, zql } from '@/zero/schema';
import { eventProtocolQueries } from '../queries';
import { assertProtocolManager, eventProtocolServerMutators } from '../server-mutators';
import { buildProtocolSnapshot, protocolSnapshotHash } from '../snapshot.server';
import { readProtocolDocument } from '../storage.server';
import {
  performProtocolAction,
  readProtocolWorkspace,
  writeProtocolSuggestionDraft,
} from '../workflow.server';
import type { ProtocolSnapshot } from '../schema';

async function addOfflineVoter(tx: ZeroTransaction, eventId: string) {
  const sql = sqlTransaction(tx);
  await sql.query("UPDATE public.event SET attendance_mode = 'offline' WHERE id = $1", [eventId]);
  await sql.query(
    `INSERT INTO public.event_offline_participant
     (event_id, source_type, first_name, last_name, attendance_status)
     VALUES ($1, 'event_extra', 'Offline', 'Voter', 'confirmed')`,
    [eventId]
  );
}

async function approve(
  tx: ZeroTransaction,
  ctx: ZeroContext,
  eventId: string,
  snapshot: ProtocolSnapshot,
  revision: number
) {
  await performProtocolAction(tx, ctx, { eventId, action: 'beginSuggestions' });
  await performProtocolAction(tx, ctx, {
    eventId,
    action: 'submitFinal',
    revision,
    previewHash: protocolSnapshotHash(snapshot),
  });
  const [round] = await rows<{ id: string }>(
    sqlTransaction(tx),
    'SELECT id FROM public.event_protocol_round WHERE event_id = $1 AND closed_at IS NULL',
    [eventId]
  );
  await performProtocolAction(tx, ctx, {
    eventId,
    action: 'offlineTally',
    roundId: round!.id,
    yes: 1,
    no: 0,
    abstain: 0,
  });
  await performProtocolAction(tx, ctx, { eventId, action: 'close', roundId: round!.id });
}

it('restricts protocol access and publishes immutable, aggregate-only versions', async () => {
  if (!process.env.ZERO_UPSTREAM_DB || !isLocalTestDatabase(process.env.ZERO_UPSTREAM_DB)) {
    throw new Error('Protocol tests require the local development database');
  }
  const ownerId = crypto.randomUUID();
  const attendeeId = crypto.randomUUID();
  const invitedId = crypto.randomUUID();
  const outsiderId = crypto.randomUUID();
  const eventId = crypto.randomUUID();
  const otherEventId = crypto.randomUUID();
  const firstItemId = crypto.randomUUID();
  const secondItemId = crypto.randomUUID();
  const addedItemId = crypto.randomUUID();
  const foreignItemId = crypto.randomUUID();
  const voteId = crypto.randomUUID();
  const openingVoteId = crypto.randomUUID();
  const restrictedVoteId = crypto.randomUUID();
  const electionId = crypto.randomUUID();
  const candidateId = crypto.randomUUID();
  const choiceId = crypto.randomUUID();
  const input = { eventId };
  const ctx = createZeroContext(ownerId);
  const attendee = createZeroContext(attendeeId);
  const rollback = new Error('rollback protocol fixtures');

  await expect(
    executeZeroTransaction(ctx, async tx => {
      const sql = sqlTransaction(tx);
      await sql.query('INSERT INTO public."user" (id) VALUES ($1), ($2), ($3), ($4)', [
        ownerId,
        attendeeId,
        invitedId,
        outsiderId,
      ]);
      await sql.query(
        `INSERT INTO public.event (id, creator_id, title, visibility)
         VALUES ($1, $3, 'Meeting', 'public'), ($2, $3, 'Other meeting', 'public')`,
        [eventId, otherEventId, ownerId]
      );
      await sql.query(
        `INSERT INTO public.event_participant (event_id, user_id, status, visibility)
         VALUES ($1, $2, 'confirmed', 'public'), ($1, $3, 'invited', 'public')`,
        [eventId, attendeeId, invitedId]
      );
      await sql.query(
        `INSERT INTO public.agenda_item (id, event_id, creator_id, title, type, status, order_index)
         VALUES ($1, $4, $6, 'Decision', 'vote', 'completed', 1),
           ($2, $4, $6, 'Election', 'election', 'in-progress', 2),
           ($3, $5, $6, 'Other agenda', 'discussion', 'pending', 1)`,
        [firstItemId, secondItemId, foreignItemId, eventId, otherEventId, ownerId]
      );
      await sql.query(
        `INSERT INTO public.vote (id, agenda_item_id, status, purpose, visibility)
         VALUES ($1, $4, 'closed', 'closing', 'public'),
           ($2, $5, 'final', 'closing', 'public'),
           ($3, $4, 'closed', 'closing', 'private')`,
        [voteId, openingVoteId, restrictedVoteId, firstItemId, secondItemId]
      );
      await sql.query(
        "INSERT INTO public.vote_choice (id, vote_id, label) VALUES ($1, $2, 'Yes')",
        [choiceId, voteId]
      );
      await sql.query(
        "INSERT INTO public.vote_offline_tally (vote_id, choice_id, phase, count) VALUES ($1, $2, 'final', 3)",
        [voteId, choiceId]
      );
      await sql.query(
        "INSERT INTO public.election (id, agenda_item_id, status, ballot_visibility) VALUES ($1, $2, 'closed', 'secret')",
        [electionId, secondItemId]
      );
      await sql.query(
        "INSERT INTO public.election_candidate (id, election_id, user_id, name) VALUES ($1, $2, $3, 'Taylor')",
        [candidateId, electionId, attendeeId]
      );
      await sql.query(
        'INSERT INTO public.final_candidate_selection (election_id, candidate_id) VALUES ($1, $2)',
        [electionId, candidateId]
      );

      const note = { ...input, agendaItemId: firstItemId, revision: 0, content: 'First note' };
      await expect(assertProtocolManager(tx, attendee, eventId)).rejects.toThrow(
        'permission_denied'
      );
      await expect(
        eventProtocolServerMutators.saveNote.fn({
          tx,
          ctx,
          args: { ...note, agendaItemId: foreignItemId },
        })
      ).rejects.toThrow('resource_not_found');
      await eventProtocolServerMutators.saveNote.fn({ tx, ctx, args: note });
      await expect(
        eventProtocolServerMutators.saveNote.fn({
          tx,
          ctx,
          args: { ...note, content: 'Late edit' },
        })
      ).rejects.toThrow('event_protocol_stale');
      expect(
        await tx.run(eventProtocolQueries.draft.fn({ args: input, ctx: attendee }))
      ).toBeUndefined();
      expect(
        await tx.run(eventProtocolQueries.note.fn({ args: note, ctx: attendee }))
      ).toBeUndefined();
      expect(
        await tx.run(eventProtocolQueries.latestPublished.fn({ args: input, ctx: attendee }))
      ).toBeUndefined();

      await addOfflineVoter(tx, eventId);
      const first = await buildProtocolSnapshot(tx, eventId);
      expect(first.items.map(item => [item.title, item.results])).toEqual([
        ['Decision', [{ kind: 'vote', outcome: 'passed', tallies: [{ label: 'Yes', count: 3 }] }]],
        [
          'Election',
          [
            { kind: 'pending' },
            { kind: 'election', winners: ['Taylor'], tallies: [{ label: 'Taylor', count: 1 }] },
          ],
        ],
      ]);
      expect(JSON.stringify(first)).not.toContain(attendeeId);
      const publish = {
        ...input,
        revision: 1,
        requestId: crypto.randomUUID(),
        previewHash: protocolSnapshotHash(first),
      };
      await expect(
        eventProtocolServerMutators.publish.fn({ tx, ctx, args: publish })
      ).rejects.toThrow('action_blocked');
      await approve(tx, ctx, eventId, first, 1);
      await eventProtocolServerMutators.publish.fn({ tx, ctx, args: publish });
      await eventProtocolServerMutators.publish.fn({ tx, ctx, args: publish });
      for (const userId of [invitedId, outsiderId, 'anon']) {
        expect(
          await tx.run(
            eventProtocolQueries.latestPublished.fn({
              args: input,
              ctx: createZeroContext(userId),
            })
          )
        ).toBeUndefined();
      }
      const published = () =>
        tx.run(eventProtocolQueries.latestPublished.fn({ args: input, ctx: attendee }));
      expect(await published()).toMatchObject({ version: 1, content: first });

      await performProtocolAction(tx, ctx, {
        eventId,
        action: 'saveVersion',
        revision: 1,
        title: 'Board checkpoint',
      });
      const checkpoint = (await readProtocolWorkspace(tx, ctx, eventId))?.versions.find(
        version => version.change_summary === 'Board checkpoint'
      );
      expect(checkpoint).toBeDefined();
      await performProtocolAction(tx, ctx, {
        eventId,
        agendaItemId: firstItemId,
        action: 'saveDiscussion',
        nativeId: 'native-thread',
        anchors: [{ blockId: 'first-block', start: 0, text: 'First note' }],
        replies: [{ id: 'initial-comment', content: 'Please clarify this decision.' }],
        removedReplyIds: [],
      });
      const discussion = (await readProtocolWorkspace(tx, ctx, eventId))?.entries.find(
        entry => entry.thread.nativeId === 'native-thread'
      );
      expect(discussion?.thread.replies).toMatchObject([
        { id: 'initial-comment', userId: ownerId },
      ]);

      await tx.mutate.agenda_item.update({
        id: firstItemId,
        title: 'Corrected decision',
        order_index: 3,
      });
      await sql.query(
        `INSERT INTO public.agenda_item (id, event_id, creator_id, title, type, status, order_index)
         VALUES ($1, $2, $3, 'Added discussion', 'discussion', 'pending', 1)`,
        [addedItemId, eventId, ownerId]
      );
      await sql.query("UPDATE public.vote SET status = 'closed' WHERE id = $1", [openingVoteId]);
      await expect(
        eventProtocolServerMutators.publish.fn({
          tx,
          ctx,
          args: { ...publish, requestId: crypto.randomUUID() },
        })
      ).rejects.toThrow('action_blocked');
      expect(await published()).toMatchObject({ version: 1, content: first });

      await eventProtocolServerMutators.saveNote.fn({
        tx,
        ctx,
        args: { ...note, revision: 1, content: 'Corrected note' },
      });
      const second = await buildProtocolSnapshot(tx, eventId);
      expect(second.items.map(item => item.title)).toEqual([
        'Added discussion',
        'Election',
        'Corrected decision',
      ]);
      expect(second.items.find(item => item.id === firstItemId)?.note).toEqual([
        { type: 'p', children: [{ text: 'Corrected note' }] },
      ]);
      await approve(tx, ctx, eventId, second, 2);
      await eventProtocolServerMutators.publish.fn({
        tx,
        ctx,
        args: {
          ...publish,
          revision: 2,
          requestId: crypto.randomUUID(),
          previewHash: protocolSnapshotHash(second),
        },
      });
      expect(await published()).toMatchObject({ version: 2, content: second });
      expect(
        await tx.run(
          zql.event_protocol_version.where('event_id', eventId).where('version', 1).one()
        )
      ).toMatchObject({ content: first });

      await performProtocolAction(tx, ctx, {
        eventId,
        action: 'restoreVersion',
        versionId: checkpoint!.id,
        revision: 2,
      });
      const restored = await readProtocolWorkspace(tx, ctx, eventId);
      expect(restored?.live.items.find(item => item.id === firstItemId)).toMatchObject({
        title: 'Corrected decision',
        note: [{ type: 'p', children: [{ text: 'First note' }] }],
      });
      await performProtocolAction(tx, ctx, { eventId, action: 'beginSuggestions' });
      // An already-open pre-upgrade ballot retains its submitted change even if
      // the old proposal has no native mark to display.
      const legacyEntry = crypto.randomUUID();
      const legacyRound = crypto.randomUUID();
      await sql.query(
        `INSERT INTO public.event_protocol_entry
         (id, event_id, agenda_item_id, author_id, kind, content, base_section_revision, state)
         VALUES ($1, $2, $3, $4, 'suggestion', $5::text::jsonb, 0, 'pending')`,
        [
          legacyEntry,
          eventId,
          secondItemId,
          ownerId,
          JSON.stringify({
            before: [],
            after: [{ type: 'p', children: [{ text: 'Legacy ballot text' }] }],
            left: null,
            right: null,
          }),
        ]
      );
      await sql.query(
        `INSERT INTO public.event_protocol_round (id, event_id, entry_id, offline_limit, offline_yes)
         VALUES ($1, $2, $3, 1, 1)`,
        [legacyRound, eventId, legacyEntry]
      );
      expect(await readProtocolWorkspace(tx, ctx, eventId)).toMatchObject({
        round: { entryId: legacyEntry, open: true },
        entries: expect.arrayContaining([
          expect.objectContaining({ id: legacyEntry, canApply: false }),
        ]),
      });
      await performProtocolAction(tx, ctx, { eventId, action: 'close', roundId: legacyRound });
      expect(
        (await readProtocolWorkspace(tx, ctx, eventId))?.live.items.find(
          item => item.id === secondItemId
        )?.note
      ).toEqual([{ type: 'p', children: [{ text: 'Legacy ballot text' }] }]);
      await performProtocolAction(tx, attendee, {
        eventId,
        agendaItemId: firstItemId,
        action: 'saveDiscussion',
        nativeId: 'native-thread',
        entryId: discussion!.id,
        anchors: [],
        replies: [{ id: 'participant-reply', content: 'I can clarify it.' }],
        removedReplyIds: [],
      });
      expect(
        (await readProtocolWorkspace(tx, ctx, eventId))?.entries.find(
          entry => entry.id === discussion!.id
        )?.thread.replies
      ).toMatchObject([{ userId: ownerId }, { userId: attendeeId }]);
      const privateProposal = {
        nativeId: 'private-proposal',
        agendaItemId: firstItemId,
        sectionRevision: 3,
        updatedAt: 2,
        markup: JSON.stringify([
          {
            type: 'p',
            children: [
              { text: 'First note' },
              {
                text: ' with a proposed addition',
                suggestion: true,
                'suggestion_private-proposal': {
                  id: 'private-proposal',
                  type: 'insert',
                  userId: attendeeId,
                },
              },
            ],
          },
        ]),
      };
      await writeProtocolSuggestionDraft(tx, attendee, eventId, privateProposal);
      expect(
        await writeProtocolSuggestionDraft(tx, attendee, eventId, {
          ...privateProposal,
          title: 'Older retry',
          updatedAt: 1,
        })
      ).toMatchObject({ updatedAt: 2, title: null });
      expect((await readProtocolWorkspace(tx, attendee, eventId))?.suggestionDrafts).toEqual([
        expect.objectContaining(privateProposal),
      ]);
      expect((await readProtocolWorkspace(tx, ctx, eventId))?.suggestionDrafts).toEqual([]);
      const submit = {
        eventId,
        action: 'suggest' as const,
        agendaItemId: firstItemId,
        nativeId: privateProposal.nativeId,
        sectionRevision: 3,
        suggestionRevision: 0,
        content: 'First note with a proposed addition',
        markup: privateProposal.markup,
      };
      await expect(
        performProtocolAction(tx, attendee, { ...submit, sectionRevision: 2 })
      ).rejects.toThrow('event_protocol_stale');
      expect((await readProtocolWorkspace(tx, attendee, eventId))?.suggestionDrafts).toHaveLength(
        1
      );
      await performProtocolAction(tx, attendee, submit);
      await performProtocolAction(tx, attendee, submit);
      expect(await writeProtocolSuggestionDraft(tx, attendee, eventId, privateProposal)).toBeNull();
      expect((await readProtocolWorkspace(tx, attendee, eventId))?.suggestionDrafts).toEqual([]);
      const competingDraft = {
        ...privateProposal,
        nativeId: 'independent-proposal',
        markup: JSON.stringify([
          {
            type: 'p',
            children: [
              {
                text: 'Updated ',
                suggestion: true,
                'suggestion_independent-proposal': {
                  id: 'independent-proposal',
                  type: 'insert',
                  userId: attendeeId,
                },
              },
              { text: 'First note' },
            ],
          },
        ]),
      };
      await writeProtocolSuggestionDraft(tx, attendee, eventId, competingDraft);
      const competingSubmission = {
        ...submit,
        nativeId: competingDraft.nativeId,
        markup: competingDraft.markup,
        content: 'Updated First note',
      };
      await expect(performProtocolAction(tx, attendee, competingSubmission)).rejects.toThrow(
        'event_protocol_stale'
      );
      expect((await readProtocolWorkspace(tx, attendee, eventId))?.suggestionDrafts).toEqual([
        expect.objectContaining(competingDraft),
      ]);
      await performProtocolAction(tx, attendee, { ...competingSubmission, suggestionRevision: 1 });
      const workspace = await readProtocolWorkspace(tx, ctx, eventId);
      const { sections } = await readProtocolDocument(tx, workspace!.documentId);
      const marked = sections.find(section => section.agendaItemId === firstItemId)?.markedChildren;
      expect(marked).toHaveLength(1);
      expect(collectSuggestionIds(marked)).toEqual(
        new Set([privateProposal.nativeId, competingDraft.nativeId])
      );
      expect(workspace?.live.items.find(item => item.id === firstItemId)?.note).toEqual([
        { type: 'p', children: [{ text: 'First note' }] },
      ]);
      expect(
        workspace?.entries.filter(entry => entry.thread.nativeId === privateProposal.nativeId)
      ).toHaveLength(1);
      const entryId = workspace?.entries.find(
        entry => entry.thread.nativeId === privateProposal.nativeId
      )?.id;
      expect(entryId).toBeDefined();
      await performProtocolAction(tx, ctx, {
        eventId,
        action: 'startProposalVote',
        entryId: entryId!,
      });
      await tx.mutate.agenda_item.update({ id: firstItemId, event_id: otherEventId });
      const archived = await readProtocolWorkspace(tx, ctx, eventId);
      expect(archived?.live.items.map(item => item.id)).not.toContain(firstItemId);
      expect(archived?.archived).toContainEqual(
        expect.objectContaining({ agendaItemId: firstItemId })
      );
      expect(archived?.entries).toContainEqual(
        expect.objectContaining({ id: entryId, state: 'obsolete' })
      );
      expect(archived?.round?.open ?? false).toBe(false);
      expect(archived?.round?.entryId).not.toBe(entryId);
      expect(
        await rows(
          sql,
          'SELECT result, closed_at FROM public.event_protocol_round WHERE entry_id = $1',
          [entryId]
        )
      ).toEqual([{ result: 'obsolete', closed_at: expect.any(Date) }]);
      expect(await published()).toMatchObject({ version: 2, content: second });
      throw rollback;
    })
  ).rejects.toBe(rollback);
});

it('preserves independent section edits, rejects competing section saves and publishes once', async () => {
  if (!process.env.ZERO_UPSTREAM_DB || !isLocalTestDatabase(process.env.ZERO_UPSTREAM_DB)) {
    throw new Error('Protocol tests require the local development database');
  }
  const ownerId = crypto.randomUUID();
  const eventId = crypto.randomUUID();
  const agendaItemId = crypto.randomUUID();
  const secondItemId = crypto.randomUUID();
  const ctx = createZeroContext(ownerId);

  await executeZeroTransaction(ctx, async tx => {
    const sql = sqlTransaction(tx);
    await sql.query('INSERT INTO public."user" (id) VALUES ($1)', [ownerId]);
    await sql.query(
      "INSERT INTO public.event (id, creator_id, title, visibility) VALUES ($1, $2, 'Concurrent meeting', 'public')",
      [eventId, ownerId]
    );
    await sql.query(
      `INSERT INTO public.agenda_item (id, event_id, creator_id, type)
       VALUES ($1, $3, $4, 'discussion'), ($2, $3, $4, 'discussion')`,
      [agendaItemId, secondItemId, eventId, ownerId]
    );
    const [participant] = await rows<{ id: string }>(
      sql,
      "INSERT INTO public.event_participant (event_id, user_id, status) VALUES ($1, $2, 'confirmed') RETURNING id",
      [eventId, ownerId]
    );
    const [role] = await rows<{ id: string }>(
      sql,
      "INSERT INTO public.role (event_id, scope, name) VALUES ($1, 'event', 'Minutes') RETURNING id",
      [eventId]
    );
    await sql.query(
      "INSERT INTO public.action_right (role_id, event_id, resource, action) VALUES ($1, $2, 'events', 'minutes')",
      [role?.id, eventId]
    );
    await sql.query(
      'INSERT INTO public.event_participant_role (event_participant_id, role_id) VALUES ($1, $2)',
      [participant?.id, role?.id]
    );
    await addOfflineVoter(tx, eventId);
  });
  try {
    const results = await Promise.allSettled(
      [
        { agendaItemId, content: 'First edit' },
        { agendaItemId, content: 'Competing edit' },
        { agendaItemId: secondItemId, content: 'Independent edit' },
      ].map(edit =>
        executeZeroTransaction(ctx, tx =>
          eventProtocolServerMutators.saveNote.fn({
            tx,
            ctx,
            args: { eventId, revision: 0, sectionRevision: 0, ...edit },
          })
        )
      )
    );
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(2);
    expect(results[2]?.status).toBe('fulfilled');
    expect(results.find(result => result.status === 'rejected')).toMatchObject({
      reason: expect.objectContaining({ message: expect.stringContaining('event_protocol_stale') }),
    });

    const snapshot = await executeZeroRead(tx => buildProtocolSnapshot(tx, eventId));
    expect(snapshot.items.find(item => item.id === secondItemId)?.note).toEqual([
      { type: 'p', children: [{ text: 'Independent edit' }] },
    ]);
    const previewHash = protocolSnapshotHash(snapshot);
    await executeZeroTransaction(ctx, tx =>
      performProtocolAction(tx, ctx, { eventId, action: 'beginSuggestions' })
    );

    let releaseFinal: () => void = () => undefined;
    let signalFinal: () => void = () => undefined;
    let signalWriter: (pid: number) => void = () => undefined;
    const finalCanCommit = new Promise<void>(resolve => {
      releaseFinal = resolve;
    });
    const finalHasLock = new Promise<void>(resolve => {
      signalFinal = resolve;
    });
    const writerPid = new Promise<number>(resolve => {
      signalWriter = resolve;
    });
    // Let the late writer reach the protocol row lock independently of the
    // application-wide authority lock.
    const connections = postgres(process.env.ZERO_UPSTREAM_DB, { max: 2 });
    const requireForAdapter = createRequire(
      import.meta.resolve('@rocicorp/zero/server/adapters/postgresjs')
    );
    const postgresForAdapter = requireForAdapter('postgres') as (
      url: string,
      options: { max: number }
    ) => Exclude<Parameters<typeof zeroPostgresJS>[1], string>;
    const writerConnection = postgresForAdapter(process.env.ZERO_UPSTREAM_DB, { max: 1 });
    const writer = zeroPostgresJS(schema, writerConnection);
    const finalSubmission = executeZeroTransaction(ctx, async tx => {
      await performProtocolAction(tx, ctx, {
        eventId,
        action: 'submitFinal',
        revision: 2,
        previewHash,
      });
      signalFinal();
      await finalCanCommit;
    });
    const finalOutcome = Promise.allSettled([finalSubmission]);
    try {
      await Promise.race([finalHasLock, finalSubmission]);
      const delayedNote = writer.transaction(async tx => {
        const [backend] = await rows<{ pid: number }>(
          sqlTransaction(tx),
          'SELECT pg_backend_pid() AS pid'
        );
        signalWriter(backend!.pid);
        await eventProtocolServerMutators.saveNote.fn({
          tx,
          ctx,
          args: {
            eventId,
            agendaItemId: secondItemId,
            revision: 2,
            sectionRevision: 1,
            content: 'Late live edit',
          },
        });
      });
      const noteOutcome = Promise.allSettled([delayedNote]);
      try {
        const pid = await Promise.race([writerPid, delayedNote.then(() => undefined)]);
        if (pid === undefined) throw new Error('Late writer did not start');
        await vi.waitFor(
          async () => {
            const [waiting] = await connections<{ blocked: boolean }[]>`
            SELECT cardinality(pg_blocking_pids(${pid})) > 0 AS blocked
          `;
            expect(waiting?.blocked).toBe(true);
          },
          { timeout: 5000 }
        );
      } finally {
        releaseFinal();
      }
      expect(await finalOutcome).toMatchObject([{ status: 'fulfilled' }]);
      expect(await noteOutcome).toMatchObject([
        {
          status: 'rejected',
          reason: expect.objectContaining({
            message: expect.stringContaining('permission_denied'),
          }),
        },
      ]);
    } finally {
      releaseFinal();
      await Promise.all([connections.end({ timeout: 2 }), writerConnection.end({ timeout: 2 })]);
    }
    await executeZeroTransaction(ctx, async tx => {
      const ballot = (await readProtocolWorkspace(tx, ctx, eventId))!.round!;
      await performProtocolAction(tx, ctx, {
        eventId,
        action: 'offlineTally',
        roundId: ballot.id,
        yes: 1,
        no: 0,
        abstain: 0,
      });
      await performProtocolAction(tx, ctx, { eventId, action: 'close', roundId: ballot.id });
    });
    const requestId = crypto.randomUUID();
    await Promise.all(
      [requestId, requestId].map(requestId =>
        executeZeroTransaction(ctx, tx =>
          eventProtocolServerMutators.publish.fn({
            tx,
            ctx,
            args: { eventId, requestId, revision: 2, previewHash },
          })
        )
      )
    );
    const versions = await executeZeroRead(tx =>
      tx.run(zql.event_protocol_version.where('event_id', eventId))
    );
    expect(versions).toHaveLength(1);
    expect(versions[0]).toMatchObject({ version: 1, content: snapshot });
  } finally {
    await executeZeroTransaction(ctx, async tx => {
      const sql = sqlTransaction(tx);
      await sql.query('DELETE FROM public.event WHERE id = $1', [eventId]);
      await sql.query('DELETE FROM public."user" WHERE id = $1', [ownerId]);
    });
  }
});

it('allows event minutes editors to preserve independent proposals and locks submitted versions', async () => {
  if (!process.env.ZERO_UPSTREAM_DB || !isLocalTestDatabase(process.env.ZERO_UPSTREAM_DB))
    throw new Error('Protocol tests require the local development database');
  const [
    ownerId,
    editorId,
    participantId,
    eventId,
    otherEventId,
    itemId,
    otherItemId,
    roleId,
    rightId,
  ] = Array.from({ length: 9 }, () => crypto.randomUUID());
  const owner = createZeroContext(ownerId);
  const editor = createZeroContext(editorId);
  const participant = createZeroContext(participantId);
  const rollback = new Error('rollback minutes permission fixtures');
  const paragraph = (id: string, text: string) => ({ id, type: 'p', children: [{ text }] });
  const opening = paragraph('opening', 'Opening remarks.');
  const budget = paragraph('budget', 'Budget discussion.');
  const blockMarkup = (id: string, text: string, type: 'insert' | 'remove') => ({
    text,
    suggestion: true,
    [`suggestion_${id}`]: { id, userId: participantId, type },
  });

  await expect(
    executeZeroTransaction(owner, async tx => {
      const sql = sqlTransaction(tx);
      await sql.query('INSERT INTO public."user" (id) VALUES ($1), ($2), ($3)', [
        ownerId,
        editorId,
        participantId,
      ]);
      await sql.query(
        "INSERT INTO public.event (id, creator_id, title, visibility) VALUES ($1, $3, 'Meeting', 'public'), ($2, $3, 'Other meeting', 'public')",
        [eventId, otherEventId, ownerId]
      );
      await sql.query(
        "INSERT INTO public.agenda_item (id, event_id, creator_id, type) VALUES ($1, $3, $5, 'discussion'), ($2, $4, $5, 'discussion')",
        [itemId, otherItemId, eventId, otherEventId, ownerId]
      );
      await sql.query(
        `INSERT INTO public.event_participant (event_id, user_id, status)
       VALUES ($1, $3, 'invited'), ($1, $4, 'confirmed'), ($2, $3, 'confirmed')`,
        [eventId, otherEventId, editorId, participantId]
      );
      await sql.query(
        "INSERT INTO public.role (id, event_id, scope, name) VALUES ($1, $2, 'event', 'Minutes')",
        [roleId, eventId]
      );
      await sql.query(
        "INSERT INTO public.action_right (id, role_id, event_id, resource, action) VALUES ($1, $2, $3, 'events', 'minutes')",
        [rightId, roleId, eventId]
      );
      await sql.query(
        `INSERT INTO public.event_participant_role (event_participant_id, role_id)
       SELECT id, $3 FROM public.event_participant WHERE event_id = $1 AND user_id = $2`,
        [eventId, editorId, roleId]
      );
      const save = (ctx: ZeroContext, sectionRevision: number, blocks: unknown[]) =>
        eventProtocolServerMutators.saveNote.fn({
          tx,
          ctx,
          args: {
            eventId,
            agendaItemId: itemId,
            revision: sectionRevision,
            sectionRevision,
            content: JSON.stringify(blocks),
          },
        });
      const workspace = async () => (await readProtocolWorkspace(tx, editor, eventId))!;
      const action = (args: Parameters<typeof performProtocolAction>[2]) =>
        performProtocolAction(tx, owner, args);
      await expect(save(editor, 0, [opening, budget])).rejects.toThrow('permission_denied');
      await sql.query(
        "UPDATE public.event_participant SET status = 'confirmed' WHERE event_id = $1 AND user_id = $2",
        [eventId, editorId]
      );
      await expect(
        eventProtocolServerMutators.createDraft.fn({
          tx,
          ctx: editor,
          args: { eventId: otherEventId },
        })
      ).rejects.toThrow('permission_denied');
      await eventProtocolServerMutators.createDraft.fn({ tx, ctx: editor, args: { eventId } });
      await expect(readProtocolWorkspace(tx, participant, eventId)).resolves.toBeNull();
      expect(await workspace()).toMatchObject({ manager: false, canEditText: true });
      await save(editor, 0, [opening, budget]);
      await addOfflineVoter(tx, eventId);
      await action({ eventId, action: 'beginSuggestions' });
      await expect(save(owner, 1, [opening, budget])).rejects.toThrow('permission_denied');
      await expect(save(participant, 1, [opening, budget])).rejects.toThrow('permission_denied');
      await expect(
        performProtocolAction(tx, editor, {
          eventId,
          action: 'submitFinal',
          revision: 1,
          previewHash: (await workspace()).hash,
        })
      ).rejects.toThrow('permission_denied');

      await performProtocolAction(tx, participant, {
        eventId,
        action: 'suggest',
        agendaItemId: itemId,
        nativeId: 'budget-proposal',
        sectionRevision: 1,
        suggestionRevision: 0,
        content: JSON.stringify([opening, paragraph('budget', ' discussion.')]),
        markup: JSON.stringify([
          opening,
          {
            ...budget,
            children: [
              blockMarkup('budget-proposal', 'Budget', 'remove'),
              { text: ' discussion.' },
            ],
          },
        ]),
      });
      await performProtocolAction(tx, participant, {
        eventId,
        action: 'suggest',
        agendaItemId: itemId,
        nativeId: 'opening-proposal',
        sectionRevision: 1,
        suggestionRevision: 1,
        content: JSON.stringify([
          paragraph('opening', 'Opening remarks. Attendance recorded.'),
          budget,
        ]),
        markup: JSON.stringify([
          {
            ...opening,
            children: [
              ...opening.children,
              blockMarkup('opening-proposal', ' Attendance recorded.', 'insert'),
            ],
          },
          budget,
        ]),
      });
      const entries = (await workspace()).entries;
      const onBudget = entries.find(entry => entry.thread.nativeId === 'budget-proposal')!;
      const onOpening = entries.find(entry => entry.thread.nativeId === 'opening-proposal')!;
      await action({ eventId, action: 'startProposalVote', entryId: onBudget.id });
      const roundId = (await workspace()).round!.id;
      await action({ eventId, action: 'offlineTally', roundId, yes: 1, no: 0, abstain: 0 });

      const revisedOpening = paragraph('opening', 'Revised opening remarks.');
      await save(editor, 1, [revisedOpening, budget]);
      const compatible = await workspace();
      expect(compatible.round).toMatchObject({ id: roundId, open: true });
      expect(collectSuggestionIds(compatible.sectionSuggestions[itemId]?.value)).toEqual(
        new Set(['opening-proposal', 'budget-proposal'])
      );
      await expect(save(editor, 1, [revisedOpening, budget])).rejects.toThrow(
        'event_protocol_stale'
      );
      await save(editor, 2, [revisedOpening, paragraph('budget', 'Financial discussion.')]);
      const conflicting = await workspace();
      expect(conflicting.round).toMatchObject({ id: roundId, open: false, result: 'obsolete' });
      expect(conflicting.entries.find(entry => entry.id === onBudget.id)).toMatchObject({
        state: 'pending',
        canApply: false,
      });
      expect(collectSuggestionIds(conflicting.sectionSuggestions[itemId]?.value)).toEqual(
        new Set(['opening-proposal'])
      );
      await expect(action({ eventId, action: 'close', roundId })).rejects.toThrow('action_blocked');
      await expect(
        action({ eventId, action: 'startProposalVote', entryId: onBudget.id })
      ).rejects.toThrow('event_protocol_stale');
      await action({ eventId, action: 'withdraw', entryId: onBudget.id });
      await action({ eventId, action: 'startProposalVote', entryId: onOpening.id });
      const newRound = (await readProtocolWorkspace(tx, owner, eventId))!.round!;
      expect(newRound.id).not.toBe(roundId);
      expect(newRound.offlineTally).toEqual({ yes: 0, no: 0, abstain: 0 });
      await action({
        eventId,
        action: 'offlineTally',
        roundId: newRound.id,
        yes: 1,
        no: 0,
        abstain: 0,
      });
      await action({ eventId, action: 'close', roundId: newRound.id });

      const beforeFinal = await workspace();
      const final = {
        eventId,
        action: 'submitFinal' as const,
        revision: beforeFinal.revision,
        previewHash: beforeFinal.hash,
      };
      await action(final);
      const finalRoundId = (await workspace()).round!.id;
      expect(await workspace()).toMatchObject({ phase: 'final_vote', canEditText: false });
      await expect(save(editor, 4, [paragraph('opening', 'Late change')])).rejects.toThrow(
        'permission_denied'
      );
      await action({ eventId, action: 'close', roundId: finalRoundId });
      expect(await workspace()).toMatchObject({ phase: 'draft', canEditText: true });
      await save(editor, 4, [paragraph('opening', 'Prepared for a second vote.')]);

      await action({ eventId, action: 'beginSuggestions' });
      const nextFinal = await workspace();
      await action({ ...final, revision: nextFinal.revision, previewHash: nextFinal.hash });
      const nextFinalRoundId = (await workspace()).round!.id;
      await action({
        eventId,
        action: 'offlineTally',
        roundId: nextFinalRoundId,
        yes: 1,
        no: 0,
        abstain: 0,
      });
      await action({ eventId, action: 'close', roundId: nextFinalRoundId });
      await expect(save(editor, 5, [opening])).rejects.toThrow('permission_denied');
      await eventProtocolServerMutators.publish.fn({
        tx,
        ctx: owner,
        args: {
          eventId,
          revision: nextFinal.revision,
          previewHash: nextFinal.hash,
          requestId: crypto.randomUUID(),
        },
      });
      await save(editor, 5, [paragraph('opening', 'Next draft.')]);
      const published = await tx.run(zql.event_protocol_version.where('event_id', eventId).one());
      expect(published?.content.items.find(item => item.id === itemId)?.note).toMatchObject([
        paragraph('opening', 'Prepared for a second vote.'),
      ]);
      await sql.query('DELETE FROM public.action_right WHERE id = $1', [rightId]);
      await expect(save(editor, 6, [opening])).rejects.toThrow('permission_denied');
      await expect(readProtocolWorkspace(tx, editor, eventId)).resolves.toBeNull();
      throw rollback;
    })
  ).rejects.toBe(rollback);
});
