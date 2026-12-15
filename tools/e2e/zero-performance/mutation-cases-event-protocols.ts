import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { queries } from '../../../src/zero/queries';
import type { MutationCase } from './mutation-case-types';
import { mutationFixtureID, MutationFixtures } from './mutation-fixtures';

export function eventProtocolMutationCases(): MutationCase[] {
  const definitions = [
    { action: 'createDraft', variant: 'create-draft', query: 'eventProtocols.draft' },
    { action: 'saveNote', variant: 'save-note', query: 'eventProtocols.note' },
    { action: 'publish', variant: 'publish-reviewed', query: 'eventProtocols.latestPublished' },
  ] as const;
  return definitions.map(({ action, variant, query }): MutationCase => ({
    name: `eventProtocols.${action}`,
    variant,
    actor: 'owner',
    outcome: 'success',
    observer: { query },
    specification: { event: 'fresh private event', operation: variant, draftRevision: 0 },
    prepare: async ({ sql, id, ownerID }) => {
      const fixtures = new MutationFixtures(sql);
      const eventId = mutationFixtureID(id, 'event');
      const agendaItemId = mutationFixtureID(id, 'agenda');
      const requestId = mutationFixtureID(id, 'request');
      const title = 'Protocol benchmark';
      const note = [{ type: 'p', children: [{ text: 'Short note' }] }];
      const snapshot = { title, startAt: null, timeZone: null, items: [] };
      const previewHash = createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
      await fixtures.insert('event', {
        id: eventId,
        creator_id: ownerID,
        title,
        visibility: 'private',
      });
      if (action === 'saveNote') {
        await fixtures.insert('agenda_item', {
          id: agendaItemId,
          event_id: eventId,
          creator_id: ownerID,
          title: 'Discussion',
          type: 'discussion',
        });
      }
      if (action === 'publish') {
        const [protocol] = await sql`insert into public.event_protocol (event_id, phase)
          values (${eventId}, 'approved') returning document_id`;
        if (!protocol) throw new Error('Expected the published protocol fixture');
        const documentVersionId = mutationFixtureID(id, 'document-version');
        await sql`insert into public.document_version (id, document_id, author_id, content, version_number)
          values (${documentVersionId}, ${protocol.document_id}, ${ownerID}, '[]'::jsonb, 1)`;
        await sql`insert into public.event_protocol_round
          (id, event_id, document_version_id, snapshot, snapshot_hash, result, closed_at, offline_limit)
          values (${mutationFixtureID(id, 'round')}, ${eventId}, ${documentVersionId},
            ${JSON.stringify(snapshot)}::text::jsonb, ${previewHash}, 'passed', now(), 0)`;
      }

      const input = { eventId };
      const protocolNote = { ...input, agendaItemId };
      const request =
        action === 'createDraft'
          ? queries.eventProtocols.draft(input)
          : action === 'saveNote'
            ? queries.eventProtocols.note(protocolNote)
            : queries.eventProtocols.latestPublished(input);
      return {
        args:
          action === 'createDraft'
            ? input
            : action === 'saveNote'
              ? { ...protocolNote, revision: 0, content: 'Short note' }
              : { ...input, revision: 0, requestId, previewHash },
        observe: { request, before: value => value == null, after: value => value != null },
        verify: async () => {
          const [draft] =
            await sql`select draft_revision from public.event_protocol where event_id = ${eventId}`;
          assert.equal(draft?.draft_revision, action === 'saveNote' ? 1 : 0);
          if (action === 'saveNote') {
            const [saved] = await sql`select content from public.event_protocol_note
              where event_id = ${eventId} and agenda_item_id = ${agendaItemId}`;
            assert.deepEqual(saved?.content, note);
          }
          if (action === 'publish') {
            const versions = await sql`select version, request_id, content_hash, content
              from public.event_protocol_version where event_id = ${eventId}`;
            assert.deepEqual(Array.from(versions), [
              {
                version: 1,
                request_id: requestId,
                content_hash: previewHash,
                content: snapshot,
              },
            ]);
          }
        },
        restore: () => fixtures.restore(),
        verifyRestored: async () => {
          await fixtures.verifyRestored();
          assert.equal(
            (await sql`select event_id from public.event_protocol where event_id = ${eventId}`)
              .length,
            0
          );
        },
      };
    },
  }));
}
