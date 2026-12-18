-- @covers schema 03_event.sql
-- @covers schema 90_foreign_keys.sql
-- @covers schema 91_triggers.sql
-- @covers schema 98_event_cohosts_publication.sql
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(7);

INSERT INTO public."user" (id) VALUES ('494cab38-6be6-4300-8d76-d87f35400001');
INSERT INTO public."group" (id, name, owner_id) VALUES
  ('494cab38-6be6-4300-8d76-d87f35400002', 'Primary', '494cab38-6be6-4300-8d76-d87f35400001'),
  ('494cab38-6be6-4300-8d76-d87f35400003', 'Cohost', '494cab38-6be6-4300-8d76-d87f35400001');
INSERT INTO public.event (id, title, creator_id, group_id, event_type) VALUES
  ('494cab38-6be6-4300-8d76-d87f35400004', 'Cohost test', '494cab38-6be6-4300-8d76-d87f35400001', '494cab38-6be6-4300-8d76-d87f35400002', 'open');

INSERT INTO public.event_cohost_group (id, event_id, group_id, inviting_group_id, status, created_at) VALUES
  ('494cab38-6be6-4300-8d76-d87f35400005', '494cab38-6be6-4300-8d76-d87f35400004', '494cab38-6be6-4300-8d76-d87f35400003', '494cab38-6be6-4300-8d76-d87f35400002', 'pending', now());

SELECT throws_ok(
  $$UPDATE public.event_cohost_group SET status = 'invalid' WHERE id = '494cab38-6be6-4300-8d76-d87f35400005'$$,
  '23514', NULL, 'only pending and accepted cohost statuses are allowed'
);
SELECT throws_ok(
  $$UPDATE public.event_cohost_group SET group_id = inviting_group_id WHERE id = '494cab38-6be6-4300-8d76-d87f35400005'$$,
  '23514', NULL, 'a primary group cannot cohost with itself'
);
SELECT throws_ok(
  $$INSERT INTO public.event_cohost_group SELECT gen_random_uuid(), event_id, group_id, inviting_group_id, status, created_at FROM public.event_cohost_group WHERE id = '494cab38-6be6-4300-8d76-d87f35400005'$$,
  '23505', NULL, 'one cohost row is allowed per event and invited group'
);
SELECT ok(
  NOT has_table_privilege('authenticated', 'public.event_cohost_group', 'SELECT') AND
  NOT has_table_privilege('anon', 'public.event_cohost_group', 'SELECT'),
  'clients must use authorized queries to read cohost rows'
);
SELECT ok(
  NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'zero' AND NOT puballtables) OR
  EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'zero' AND schemaname = 'public' AND tablename = 'event_cohost_group'),
  'an explicit legacy Zero publication includes cohost rows'
);

DELETE FROM public."group" WHERE id = '494cab38-6be6-4300-8d76-d87f35400002';
SELECT is((SELECT count(*) FROM public.event_cohost_group WHERE id = '494cab38-6be6-4300-8d76-d87f35400005'), 0::bigint, 'deleting the primary group removes the cohost link');
SELECT is((SELECT count(*) FROM public.event WHERE id = '494cab38-6be6-4300-8d76-d87f35400004' AND group_id IS NULL), 1::bigint, 'the event survives deletion of its primary group');

SELECT * FROM finish();
ROLLBACK;
