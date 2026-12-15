-- @covers schema 06_agenda.sql
-- @covers schema 90_foreign_keys.sql
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

SELECT plan(4);

INSERT INTO public."user" (id, handle)
VALUES
  ('c0d00000-0000-4000-8000-000000000001', 'agenda-lead-test-creator'),
  ('c0d00000-0000-4000-8000-000000000002', 'agenda-lead-test-presenter');

INSERT INTO public.agenda_item (id, creator_id, type)
VALUES ('c0d00000-0000-4000-8000-000000000003', 'c0d00000-0000-4000-8000-000000000001', 'speech');

SELECT is(
  (SELECT lead_user_id FROM public.agenda_item WHERE id = 'c0d00000-0000-4000-8000-000000000003'),
  NULL::uuid,
  'an agenda item can be created without an assigned user'
);

SELECT throws_ok(
  $sql$ UPDATE public.agenda_item SET lead_user_id = 'c0d00000-0000-4000-8000-000000000004'
          WHERE id = 'c0d00000-0000-4000-8000-000000000003' $sql$,
  '23503', NULL, 'the assigned user must reference an existing account'
);

UPDATE public.agenda_item SET lead_user_id = 'c0d00000-0000-4000-8000-000000000002'
WHERE id = 'c0d00000-0000-4000-8000-000000000003';

SELECT is(
  (SELECT lead_user_id FROM public.agenda_item WHERE id = 'c0d00000-0000-4000-8000-000000000003'),
  'c0d00000-0000-4000-8000-000000000002'::uuid,
  'a separate account can be assigned'
);

DELETE FROM public."user" WHERE id = 'c0d00000-0000-4000-8000-000000000002';

SELECT results_eq(
  $sql$ SELECT creator_id, lead_user_id FROM public.agenda_item
        WHERE id = 'c0d00000-0000-4000-8000-000000000003' $sql$,
  $sql$ VALUES ('c0d00000-0000-4000-8000-000000000001'::uuid, NULL::uuid) $sql$,
  'deleting the assigned account keeps the agenda item and its creator'
);

SELECT * FROM finish();
ROLLBACK;
