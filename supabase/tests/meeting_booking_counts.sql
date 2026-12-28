-- @covers schema 03_event.sql
-- @covers schema 91_triggers.sql
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(7);

INSERT INTO public."user" (id) VALUES
  ('db410000-0000-4000-8000-000000000001'),
  ('db410000-0000-4000-8000-000000000002'),
  ('db410000-0000-4000-8000-000000000003');

INSERT INTO public.event (id, title, creator_id, event_type, meeting_type, is_bookable)
VALUES ('db410000-0000-4000-8000-000000000004', 'Meeting booking counts',
        'db410000-0000-4000-8000-000000000001', 'meeting', 'public-meeting', true);

CREATE TEMP VIEW booking_counts AS
SELECT meeting_booking_counts AS counts FROM public.event
WHERE id = 'db410000-0000-4000-8000-000000000004';

SELECT is((SELECT counts FROM booking_counts), '{}'::jsonb, 'an empty meeting has no bookings');

INSERT INTO public.event_participant (event_id, user_id, instance_date, status)
SELECT 'db410000-0000-4000-8000-000000000004', user_id, instance_date, 'active'
FROM (VALUES
  ('db410000-0000-4000-8000-000000000001'::uuid, NULL::timestamptz),
  ('db410000-0000-4000-8000-000000000002', '1970-01-01 00:00:00+00'),
  ('db410000-0000-4000-8000-000000000003', NULL),
  ('db410000-0000-4000-8000-000000000002', '2027-01-01 18:00:00+00'),
  ('db410000-0000-4000-8000-000000000003', '2027-01-08 18:00:00+00')
) AS bookings(user_id, instance_date);

SELECT is(
  (SELECT counts FROM booking_counts),
  '{"0":2,"1798826400000":1,"1799431200000":1}'::jsonb,
  'counts keep occurrences separate, merge legacy one-time dates and exclude the organizer'
);

DELETE FROM public.event_participant
WHERE event_id = 'db410000-0000-4000-8000-000000000004'
  AND instance_date = '1970-01-01 00:00:00+00';
SELECT is((SELECT counts -> '0' FROM booking_counts), '1'::jsonb, 'cancelling frees a spot');

UPDATE public.event_participant SET instance_date = '2027-01-08 18:00:00+00'
WHERE event_id = 'db410000-0000-4000-8000-000000000004'
  AND instance_date = '2027-01-01 18:00:00+00';
SELECT is(
  (SELECT counts FROM booking_counts), '{"0":1,"1799431200000":2}'::jsonb,
  'moving a booking refreshes both occurrences'
);

UPDATE public.event SET creator_id = 'db410000-0000-4000-8000-000000000002'
WHERE id = 'db410000-0000-4000-8000-000000000004';
SELECT is(
  (SELECT counts FROM booking_counts), '{"0":2,"1799431200000":1}'::jsonb,
  'a change of organizer updates the exclusion'
);

UPDATE public.event SET meeting_type = NULL
WHERE id = 'db410000-0000-4000-8000-000000000004';
SELECT is((SELECT counts FROM booking_counts), '{}'::jsonb, 'ordinary events have no booking counts');

SELECT ok(
  NOT has_function_privilege('authenticated', 'public.refresh_meeting_booking_counts(uuid[])', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.sync_meeting_booking_counts()', 'EXECUTE'),
  'clients cannot invoke the maintenance functions'
);

SELECT * FROM finish();
ROLLBACK;
