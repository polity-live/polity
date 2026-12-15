ALTER TABLE public.event_protocol
    ADD COLUMN document_id uuid UNIQUE,
    ADD COLUMN phase text NOT NULL DEFAULT 'draft' CHECK (phase IN ('draft', 'suggestions', 'final_vote', 'approved')),
    ADD COLUMN workflow_revision integer NOT NULL DEFAULT 0;

ALTER TABLE public.event_protocol_note ADD COLUMN section_revision integer NOT NULL DEFAULT 1;

UPDATE public.event_protocol SET document_id = gen_random_uuid() WHERE document_id IS NULL;

INSERT INTO public.document (id, editing_mode, content_revision, content)
SELECT protocol.document_id, 'event_protocol', protocol.draft_revision,
    COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
            'type', 'protocol-section',
            'id', 'section-' || note.agenda_item_id,
            'agendaItemId', note.agenda_item_id,
            'revision', note.section_revision,
            'children', note.content
        ) ORDER BY note.agenda_item_id)
        FROM public.event_protocol_note note WHERE note.event_id = protocol.event_id
    ), '[]'::jsonb)
FROM public.event_protocol protocol;

CREATE FUNCTION public.create_event_protocol_document() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    IF NEW.document_id IS NULL THEN
        INSERT INTO public.document (editing_mode, content)
        VALUES ('event_protocol', '[]'::jsonb) RETURNING id INTO NEW.document_id;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER create_event_protocol_document BEFORE INSERT ON public.event_protocol
FOR EACH ROW EXECUTE FUNCTION public.create_event_protocol_document();

CREATE FUNCTION public.delete_event_protocol_document() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    DELETE FROM public.document WHERE id = OLD.document_id AND editing_mode = 'event_protocol';
    RETURN OLD;
END;
$$;

CREATE TRIGGER delete_event_protocol_document AFTER DELETE ON public.event_protocol
FOR EACH ROW EXECUTE FUNCTION public.delete_event_protocol_document();

REVOKE ALL ON FUNCTION public.create_event_protocol_document(), public.delete_event_protocol_document()
    FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.event_protocol ALTER COLUMN document_id SET NOT NULL;
ALTER TABLE public.event_protocol ADD FOREIGN KEY (document_id) REFERENCES public.document(id);

CREATE TABLE public.event_protocol_entry (
    id uuid PRIMARY KEY,
    event_id uuid NOT NULL REFERENCES public.event_protocol(event_id) ON DELETE CASCADE,
    agenda_item_id uuid NOT NULL,
    author_id uuid REFERENCES public."user"(id) ON DELETE SET NULL,
    author_name text,
    kind text NOT NULL CHECK (kind IN ('comment', 'suggestion')),
    content jsonb NOT NULL,
    base_section_revision integer,
    state text CHECK (state IN ('pending', 'accepted', 'rejected', 'withdrawn', 'obsolete')),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_event_protocol_entry_event ON public.event_protocol_entry(event_id, created_at, id);

CREATE TABLE public.event_protocol_round (
    id uuid PRIMARY KEY,
    event_id uuid NOT NULL REFERENCES public.event_protocol(event_id) ON DELETE CASCADE,
    entry_id uuid REFERENCES public.event_protocol_entry(id) ON DELETE CASCADE,
    document_version_id uuid REFERENCES public.document_version(id) ON DELETE CASCADE,
    snapshot jsonb,
    snapshot_hash text,
    result text CHECK (result IN ('passed', 'rejected', 'tie', 'obsolete')),
    published_version integer,
    opened_at timestamptz NOT NULL DEFAULT now(),
    closed_at timestamptz,
    offline_limit integer NOT NULL CHECK (offline_limit >= 0),
    offline_yes integer NOT NULL DEFAULT 0 CHECK (offline_yes >= 0),
    offline_no integer NOT NULL DEFAULT 0 CHECK (offline_no >= 0),
    offline_abstain integer NOT NULL DEFAULT 0 CHECK (offline_abstain >= 0),
    CHECK ((entry_id IS NOT NULL AND document_version_id IS NULL) OR
           (entry_id IS NULL AND document_version_id IS NOT NULL AND snapshot IS NOT NULL))
);

CREATE UNIQUE INDEX idx_event_protocol_round_open ON public.event_protocol_round(event_id) WHERE closed_at IS NULL;
CREATE INDEX idx_event_protocol_round_event ON public.event_protocol_round(event_id, opened_at DESC, id);

CREATE TABLE public.event_protocol_voter (
    round_id uuid NOT NULL REFERENCES public.event_protocol_round(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
    channel text NOT NULL CHECK (channel IN ('online', 'offline')),
    choice text CHECK (choice IN ('yes', 'no', 'abstain')),
    PRIMARY KEY (round_id, user_id)
);

ALTER TABLE public.event_protocol_entry ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_protocol_round ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_protocol_voter ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.event_protocol_entry, public.event_protocol_round, public.event_protocol_voter
    FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.archive_event_protocol_item() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.event_id IS NOT DISTINCT FROM OLD.event_id THEN
        RETURN NULL;
    END IF;
    WITH obsolete AS (
        UPDATE public.event_protocol_entry
        SET state = 'obsolete'
        WHERE event_id = OLD.event_id AND agenda_item_id = OLD.id AND state = 'pending'
        RETURNING id
    )
    UPDATE public.event_protocol_round
    SET result = 'obsolete', closed_at = now()
    WHERE closed_at IS NULL AND entry_id IN (SELECT id FROM obsolete);
    UPDATE public.event_protocol SET workflow_revision = workflow_revision + 1
    WHERE event_id = OLD.event_id;
    RETURN NULL;
END;
$$;

CREATE TRIGGER archive_event_protocol_item AFTER DELETE OR UPDATE OF event_id ON public.agenda_item
FOR EACH ROW EXECUTE FUNCTION public.archive_event_protocol_item();

REVOKE ALL ON FUNCTION public.archive_event_protocol_item() FROM PUBLIC, anon, authenticated, service_role;
