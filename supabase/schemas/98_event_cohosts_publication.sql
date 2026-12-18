-- MANUAL_SQL: Include cohosts in an existing legacy publication with an explicit table list.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'zero' AND NOT puballtables)
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'zero' AND schemaname = 'public' AND tablename = 'event_cohost_group'
     ) THEN
    ALTER PUBLICATION zero ADD TABLE public.event_cohost_group;
  END IF;
END
$$;
