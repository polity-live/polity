-- @covers schema 06_2_protocol_workflow.sql
-- @covers schema 06_3_protocol_suggestion_draft.sql
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(8);

INSERT INTO public."user" (id) VALUES ('aab12101-0000-4000-8000-000000000001');
INSERT INTO public.event (id, creator_id, title, visibility)
VALUES ('aab12101-0000-4000-8000-000000000002', 'aab12101-0000-4000-8000-000000000001', 'Minutes', 'public');
INSERT INTO public.event_protocol (event_id)
VALUES ('aab12101-0000-4000-8000-000000000002');
INSERT INTO public.agenda_item (id, event_id, creator_id, type)
VALUES ('aab12101-0000-4000-8000-000000000003', 'aab12101-0000-4000-8000-000000000002',
        'aab12101-0000-4000-8000-000000000001', 'discussion');

SELECT is(
  (SELECT document.editing_mode FROM public.event_protocol protocol
   JOIN public.document document ON document.id = protocol.document_id
   WHERE protocol.event_id = 'aab12101-0000-4000-8000-000000000002'),
  'event_protocol',
  'a protocol creates a dedicated Plate document'
);

INSERT INTO public.event_protocol_entry (id, event_id, agenda_item_id, kind, content, state)
VALUES ('aab12101-0000-4000-8000-000000000004', 'aab12101-0000-4000-8000-000000000002',
        'aab12101-0000-4000-8000-000000000003', 'suggestion', '{}', 'pending');
INSERT INTO public.event_protocol_round (id, event_id, entry_id, offline_limit)
VALUES ('aab12101-0000-4000-8000-000000000005', 'aab12101-0000-4000-8000-000000000002',
        'aab12101-0000-4000-8000-000000000004', 0);

INSERT INTO public.event_protocol_suggestion_draft
  (event_id, author_id, native_id, agenda_item_id, section_revision, updated_at_ms)
VALUES ('aab12101-0000-4000-8000-000000000002', 'aab12101-0000-4000-8000-000000000001',
        'private', 'aab12101-0000-4000-8000-000000000003', 0, 1);

SELECT ok(
  NOT has_table_privilege('authenticated', 'public.event_protocol_suggestion_draft', 'SELECT')
  AND NOT has_table_privilege('anon', 'public.event_protocol_suggestion_draft', 'INSERT'),
  'the direct API cannot read or create private suggestion drafts'
);

SELECT throws_ok(
  $$INSERT INTO public.event_protocol_round (id, event_id, entry_id, offline_limit)
    VALUES ('aab12101-0000-4000-8000-000000000006', 'aab12101-0000-4000-8000-000000000002',
            'aab12101-0000-4000-8000-000000000004', 0)$$,
  '23505', NULL, 'only one protocol ballot per event can be open'
);

DELETE FROM public.agenda_item WHERE id = 'aab12101-0000-4000-8000-000000000003';

SELECT is(
  (SELECT count(*)::integer FROM public.event_protocol_suggestion_draft
   WHERE event_id = 'aab12101-0000-4000-8000-000000000002'),
  0, 'deleting a TOP also deletes its private suggestion drafts'
);

SELECT is(
  (SELECT state FROM public.event_protocol_entry WHERE id = 'aab12101-0000-4000-8000-000000000004'),
  'obsolete', 'deleting a TOP invalidates its pending proposal'
);
SELECT is(
  (SELECT result FROM public.event_protocol_round
   WHERE id = 'aab12101-0000-4000-8000-000000000005' AND closed_at IS NOT NULL),
  'obsolete', 'deleting a TOP closes its open proposal ballot'
);

SELECT ok(
  NOT has_table_privilege('authenticated', 'public.event_protocol_entry', 'SELECT')
  AND NOT has_table_privilege('authenticated', 'public.event_protocol_round', 'UPDATE')
  AND NOT has_table_privilege('authenticated', 'public.event_protocol_voter', 'SELECT'),
  'the direct API cannot bypass workflow access or expose individual ballots'
);

CREATE TEMP TABLE protocol_document_to_delete AS
SELECT document_id FROM public.event_protocol WHERE event_id = 'aab12101-0000-4000-8000-000000000002';
DELETE FROM public.event WHERE id = 'aab12101-0000-4000-8000-000000000002';
SELECT is(
  (SELECT count(*)::integer FROM public.document WHERE id IN (SELECT document_id FROM protocol_document_to_delete)),
  0, 'deleting a protocol also deletes its Plate document'
);

SELECT * FROM finish();
ROLLBACK;
