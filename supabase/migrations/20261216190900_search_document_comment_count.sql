ALTER TABLE public.search_document
  ADD COLUMN comment_count integer DEFAULT 0 NOT NULL;

CREATE FUNCTION public.search_document_comment_count(payload jsonb) RETURNS integer
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $$
  SELECT CASE
    WHEN jsonb_typeof(payload #> '{stats,comments}') = 'number' THEN
      least(2147483647, greatest(0, trunc((payload #>> '{stats,comments}')::numeric)))::integer
    ELSE 0
  END;
$$;

CREATE FUNCTION public.sync_search_document_comment_count() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
BEGIN
  NEW.comment_count := public.search_document_comment_count(NEW.card_payload);
  RETURN NEW;
END;
$$;

CREATE TRIGGER sync_search_document_comment_count
  BEFORE INSERT OR UPDATE OF card_payload ON public.search_document
  FOR EACH ROW EXECUTE FUNCTION public.sync_search_document_comment_count();

UPDATE public.search_document
SET comment_count = public.search_document_comment_count(card_payload)
WHERE public.search_document_comment_count(card_payload) > 0;

REVOKE EXECUTE ON FUNCTION public.search_document_comment_count(jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.sync_search_document_comment_count()
  FROM PUBLIC, anon, authenticated, service_role;
