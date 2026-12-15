CREATE TABLE public.event_protocol (
    event_id uuid PRIMARY KEY REFERENCES public.event(id) ON DELETE CASCADE,
    draft_revision integer NOT NULL DEFAULT 0 CHECK (draft_revision >= 0)
);

CREATE TABLE public.event_protocol_note (
    event_id uuid NOT NULL REFERENCES public.event_protocol(event_id) ON DELETE CASCADE,
    agenda_item_id uuid NOT NULL REFERENCES public.agenda_item(id) ON DELETE CASCADE,
    content jsonb NOT NULL CHECK (jsonb_typeof(content) = 'array'),
    PRIMARY KEY (event_id, agenda_item_id)
);

CREATE INDEX idx_event_protocol_note_agenda_item ON public.event_protocol_note (agenda_item_id);

CREATE TABLE public.event_protocol_version (
    event_id uuid NOT NULL REFERENCES public.event_protocol(event_id) ON DELETE CASCADE,
    version integer NOT NULL CHECK (version > 0),
    request_id uuid NOT NULL,
    published_at timestamptz NOT NULL,
    published_by_id uuid REFERENCES public."user"(id) ON DELETE SET NULL,
    published_by_name text,
    content_hash text NOT NULL CHECK (content_hash ~ '^[0-9a-f]{64}$'),
    content jsonb NOT NULL CHECK (jsonb_typeof(content) = 'object'),
    PRIMARY KEY (event_id, version),
    UNIQUE (event_id, request_id)
);

CREATE INDEX idx_event_protocol_version_publisher ON public.event_protocol_version (published_by_id);

ALTER TABLE public.event_protocol ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_protocol_note ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_protocol_version ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.event_protocol, public.event_protocol_note, public.event_protocol_version
    FROM PUBLIC, anon, authenticated;

-- Zero normally owns its publications. Extend the explicit legacy publication when present.
DO $$
DECLARE protocol_table text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'zero' AND NOT puballtables) THEN
    FOREACH protocol_table IN ARRAY ARRAY['event_protocol', 'event_protocol_note', 'event_protocol_version'] LOOP
      IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'zero' AND schemaname = 'public' AND tablename = protocol_table
      ) THEN
        EXECUTE format('ALTER PUBLICATION zero ADD TABLE public.%I', protocol_table);
      END IF;
    END LOOP;
  END IF;
END
$$;
