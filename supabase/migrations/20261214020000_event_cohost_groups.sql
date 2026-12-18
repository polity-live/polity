CREATE TABLE public.event_cohost_group (
    id uuid NOT NULL,
    event_id uuid NOT NULL,
    group_id uuid NOT NULL,
    inviting_group_id uuid NOT NULL,
    status text NOT NULL,
    created_at timestamp with time zone NOT NULL,
    CONSTRAINT event_cohost_group_pkey PRIMARY KEY (id),
    CONSTRAINT event_cohost_group_event_id_group_id_key UNIQUE (event_id, group_id),
    CONSTRAINT event_cohost_group_status_check CHECK (status IN ('pending', 'accepted')),
    CONSTRAINT event_cohost_group_distinct_groups_check CHECK (inviting_group_id <> group_id)
);

ALTER TABLE ONLY public.event_cohost_group
    ADD CONSTRAINT event_cohost_group_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.event(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.event_cohost_group
    ADD CONSTRAINT event_cohost_group_group_id_fkey FOREIGN KEY (group_id) REFERENCES public."group"(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.event_cohost_group
    ADD CONSTRAINT event_cohost_group_inviting_group_id_fkey FOREIGN KEY (inviting_group_id) REFERENCES public."group"(id) ON DELETE CASCADE;

CREATE INDEX idx_event_cohost_group_group_status ON public.event_cohost_group (group_id, status);
CREATE INDEX idx_event_cohost_group_inviting_group ON public.event_cohost_group (inviting_group_id);
ALTER TABLE public.event_cohost_group ENABLE ROW LEVEL SECURITY;
CREATE POLICY service_role_all ON public.event_cohost_group TO service_role USING (true);

CREATE FUNCTION public.detach_cohosted_events_from_primary_group() RETURNS trigger
    LANGUAGE plpgsql SET search_path TO ''
    AS $$
BEGIN
  UPDATE public.event AS event
  SET group_id = NULL
  WHERE event.group_id = OLD.id
    AND EXISTS (
      SELECT 1 FROM public.event_cohost_group AS cohost
      WHERE cohost.event_id = event.id AND cohost.inviting_group_id = OLD.id
    );
  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION public.detach_cohosted_events_from_primary_group() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER detach_cohosted_events_before_group_delete BEFORE DELETE ON public."group" FOR EACH ROW EXECUTE FUNCTION public.detach_cohosted_events_from_primary_group();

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
