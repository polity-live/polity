-- @covers schema 08_todo.sql
-- @covers schema 21_search_document.sql
-- @covers schema 90_foreign_keys.sql
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(6);

INSERT INTO public."user" (id, handle) VALUES
  ('cf81e447-2c78-4e8d-a087-b1027a4cc401', 'todo-links-owner'),
  ('cf81e447-2c78-4e8d-a087-b1027a4cc402', 'todo-links-member'),
  ('cf81e447-2c78-4e8d-a087-b1027a4cc403', 'todo-links-context-owner');

INSERT INTO public."group" (id, name, owner_id, visibility)
VALUES ('cf81e447-2c78-4e8d-a087-b1027a4cc410', 'Todo links group', 'cf81e447-2c78-4e8d-a087-b1027a4cc401', 'private');

INSERT INTO public.group_membership (group_id, user_id, status)
VALUES ('cf81e447-2c78-4e8d-a087-b1027a4cc410', 'cf81e447-2c78-4e8d-a087-b1027a4cc402', 'active');

INSERT INTO public.event (id, title, creator_id, visibility)
VALUES ('cf81e447-2c78-4e8d-a087-b1027a4cc420', 'Linked event', 'cf81e447-2c78-4e8d-a087-b1027a4cc403', 'private');

INSERT INTO public.amendment (id, title, created_by_id, visibility)
VALUES ('cf81e447-2c78-4e8d-a087-b1027a4cc430', 'Linked amendment', 'cf81e447-2c78-4e8d-a087-b1027a4cc403', 'private');

INSERT INTO public.todo (id, title, creator_id, group_id, visibility, event_id, amendment_id)
VALUES (
  'cf81e447-2c78-4e8d-a087-b1027a4cc440', 'Linked todo',
  'cf81e447-2c78-4e8d-a087-b1027a4cc401', 'cf81e447-2c78-4e8d-a087-b1027a4cc410', 'group',
  'cf81e447-2c78-4e8d-a087-b1027a4cc420', 'cf81e447-2c78-4e8d-a087-b1027a4cc430'
);

INSERT INTO public.timeline_event (id, entity_type, content_type, todo_id, event_id)
VALUES (
  'cf81e447-2c78-4e8d-a087-b1027a4cc450', 'todo', 'todo',
  'cf81e447-2c78-4e8d-a087-b1027a4cc440', 'cf81e447-2c78-4e8d-a087-b1027a4cc420'
);

SELECT set_eq(
  $$ SELECT user_id FROM public.search_document_acl WHERE document_id = 'todo:cf81e447-2c78-4e8d-a087-b1027a4cc440' $$,
  $$ VALUES ('cf81e447-2c78-4e8d-a087-b1027a4cc401'::uuid), ('cf81e447-2c78-4e8d-a087-b1027a4cc402'::uuid) $$,
  'a group todo gets its own group access independently of linked targets'
);

UPDATE public.event SET visibility = 'public' WHERE id = 'cf81e447-2c78-4e8d-a087-b1027a4cc420';

SELECT is(
  (SELECT visibility FROM public.search_document WHERE id = 'timeline_event:cf81e447-2c78-4e8d-a087-b1027a4cc450'),
  'group', 'publishing a linked event preserves the group todo feed visibility'
);
SELECT set_eq(
  $$ SELECT user_id FROM public.search_document_acl WHERE document_id = 'timeline_event:cf81e447-2c78-4e8d-a087-b1027a4cc450' $$,
  $$ SELECT user_id FROM public.search_document_acl WHERE document_id = 'todo:cf81e447-2c78-4e8d-a087-b1027a4cc440' $$,
  'the linked todo and its feed entry share the same search ACL'
);

DELETE FROM public.event WHERE id = 'cf81e447-2c78-4e8d-a087-b1027a4cc420';

SELECT ok(
  (SELECT event_id IS NULL AND amendment_id = 'cf81e447-2c78-4e8d-a087-b1027a4cc430'
   FROM public.todo WHERE id = 'cf81e447-2c78-4e8d-a087-b1027a4cc440'),
  'deleting an event clears only its todo link'
);

DELETE FROM public.amendment WHERE id = 'cf81e447-2c78-4e8d-a087-b1027a4cc430';

SELECT ok(
  (SELECT event_id IS NULL AND amendment_id IS NULL
   FROM public.todo WHERE id = 'cf81e447-2c78-4e8d-a087-b1027a4cc440'),
  'the todo survives deletion of both targets'
);
SELECT throws_ok(
  $$ UPDATE public.todo SET event_id = 'cf81e447-2c78-4e8d-a087-b1027a4cc420' WHERE id = 'cf81e447-2c78-4e8d-a087-b1027a4cc440' $$,
  '23503', NULL, 'the database rejects references to a deleted target'
);

SELECT * FROM finish();
ROLLBACK;
