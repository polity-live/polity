CREATE TABLE public.event_protocol_suggestion_draft (
    event_id uuid NOT NULL REFERENCES public.event_protocol(event_id) ON DELETE CASCADE,
    author_id uuid NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
    native_id text NOT NULL,
    agenda_item_id uuid NOT NULL REFERENCES public.agenda_item(id) ON DELETE CASCADE,
    section_revision integer NOT NULL CHECK (section_revision >= 0),
    markup text,
    title text,
    updated_at_ms bigint NOT NULL,
    PRIMARY KEY (event_id, author_id, native_id)
);

ALTER TABLE public.event_protocol_suggestion_draft ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.event_protocol_suggestion_draft FROM PUBLIC, anon, authenticated;
