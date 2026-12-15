-- @covers schema 06_1_event_protocol.sql
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(6);

INSERT INTO public."user" (id) VALUES ('aab12100-0000-4000-8000-000000000001');
INSERT INTO public.event (id, creator_id, title, visibility)
VALUES ('aab12100-0000-4000-8000-000000000002', 'aab12100-0000-4000-8000-000000000001', 'Minutes', 'public');
INSERT INTO public.event_protocol (event_id)
VALUES ('aab12100-0000-4000-8000-000000000002');

SELECT is(
  (SELECT draft_revision FROM public.event_protocol WHERE event_id = 'aab12100-0000-4000-8000-000000000002'),
  0,
  'an event starts with revision zero'
);

SELECT throws_ok(
  $$UPDATE public.event_protocol SET draft_revision = -1 WHERE event_id = 'aab12100-0000-4000-8000-000000000002'$$,
  '23514', NULL, 'negative revisions are rejected'
);

INSERT INTO public.event_protocol_version (event_id, version, request_id, published_at, content_hash, content)
VALUES (
  'aab12100-0000-4000-8000-000000000002', 1, 'aab12100-0000-4000-8000-000000000003',
  now(), repeat('a', 64), '{"items":[]}'
);

SELECT throws_ok(
  $$INSERT INTO public.event_protocol_version (event_id, version, request_id, published_at, content_hash, content)
    VALUES ('aab12100-0000-4000-8000-000000000002', 2, 'aab12100-0000-4000-8000-000000000003',
      now(), repeat('a', 64), '{"items":[]}')$$,
  '23505', NULL, 'duplicate publication requests are rejected'
);

SELECT ok(
  NOT has_table_privilege('authenticated', 'public.event_protocol_note', 'SELECT')
  AND NOT has_table_privilege('anon', 'public.event_protocol_version', 'SELECT'),
  'direct API roles cannot read protocol data'
);

SELECT ok(
  NOT has_table_privilege('authenticated', 'public.event_protocol_version', 'UPDATE'),
  'direct API roles cannot change published versions'
);

DELETE FROM public.event WHERE id = 'aab12100-0000-4000-8000-000000000002';
SELECT is(
  (SELECT count(*)::integer FROM public.event_protocol_version WHERE event_id = 'aab12100-0000-4000-8000-000000000002'),
  0,
  'deleting an event removes its versions'
);

SELECT * FROM finish();
ROLLBACK;
